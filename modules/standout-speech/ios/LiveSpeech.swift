import AVFoundation
import Foundation
import Speech

/// Where the audio goes: one recognition engine at a time (the classic recognizer or the iOS 26 analyzer).
protocol SpeechBackend: AnyObject {
  /// Called on the audio thread with every microphone buffer.
  func append(_ buffer: AVAudioPCMBuffer)
  /// New words to expect (a new card): no audio is touched.
  func setHints(_ hints: [String])
  /// The game is over, or the language changed.
  func finish()
}

typealias ResultHandler = (_ alternatives: [String], _ isFinal: Bool, _ source: String) -> Void
typealias ErrorHandler = (_ code: String, _ message: String) -> Void

/// One microphone for the whole game. All the state lives on the main thread; only `feed` runs on the audio thread.
final class LiveSpeech {
  typealias Emit = (String, [String: Any]) -> Void

  private let emit: Emit
  private let engine = AVAudioEngine()
  private let sinkLock = NSLock()
  private var sink: SpeechBackend?
  private var backend: SpeechBackend?
  private var lang = ""
  /// the language of the commands (the first one): used when the phone cannot listen in a card's language
  private var baseLang = ""
  private var hints: [String] = []
  private var alternatives = 5
  private var running = false
  /// grows every time the engine is replaced: a late engine (still loading) for an old language is thrown away
  private var generation = 0
  private var observers: [NSObjectProtocol] = []

  init(emit: @escaping Emit) {
    self.emit = emit
  }

  // MARK: - which engine

  static func engineFor(_ lang: String) async -> String {
    #if compiler(>=6.2)
      if #available(iOS 26.0, *) {
        if await AnalyzerBackend.ready(lang: lang) { return "analyzer" }
      }
    #endif
    return "classic"
  }

  // MARK: - start, update, stop

  func start(lang: String, hints: [String], alternatives: Int) {
    DispatchQueue.main.async {
      self.lang = lang
      self.baseLang = lang
      self.hints = hints
      self.alternatives = alternatives
      do {
        try self.setUpSession()
        try self.startAudio()
      } catch {
        self.emit("onError", ["code": "audio-capture", "message": "\(error)"])
        self.stop(emitEnd: true)
        return
      }
      self.running = true
      self.watch()
      self.emit("onStart", [:])
      self.makeBackend()
    }
  }

  func update(lang: String, hints: [String]) {
    DispatchQueue.main.async {
      guard self.running else { return }
      if lang == self.lang {
        guard hints != self.hints else { return }
        self.hints = hints
        if self.backend is ClassicBackend {
          // the classic recognizer takes the new words with a new request; the audio goes on
          self.backend?.setHints(hints)
        } else {
          // the new engine is rebuilt with them (the classic one listens while it loads)
          self.makeBackend()
        }
      } else {
        self.lang = lang
        self.hints = hints
        self.makeBackend()
      }
    }
  }

  func stop(emitEnd: Bool) {
    let work = {
      let was = self.running
      self.running = false
      self.generation += 1
      self.install(nil)
      for o in self.observers { NotificationCenter.default.removeObserver(o) }
      self.observers = []
      self.engine.inputNode.removeTap(onBus: 0)
      if self.engine.isRunning { self.engine.stop() }
      if emitEnd && was { self.emit("onEnd", [:]) }
    }
    if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
  }

  // MARK: - audio

  /// Set once for the whole game: recording and playback together, the voice on the loudspeaker, and wireless
  /// headphones in their good quality (A2DP: the microphone of the phone is used, the sound stays clean).
  private func setUpSession() throws {
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(
      .playAndRecord,
      mode: .default,
      options: [.defaultToSpeaker, .allowBluetoothA2DP]
    )
    try session.setActive(true)
  }

  private func startAudio() throws {
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else {
      throw NSError(domain: "StandoutSpeech", code: 1, userInfo: [NSLocalizedDescriptionKey: "no microphone"])
    }
    input.removeTap(onBus: 0)
    input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in
      self?.feed(buffer)
    }
    engine.prepare()
    try engine.start()
  }

  private func feed(_ buffer: AVAudioPCMBuffer) {
    sinkLock.lock()
    let target = sink
    sinkLock.unlock()
    target?.append(buffer)
  }

  /// The audio route changed (headphones in or out) or a call interrupted us: start the microphone again.
  private func watch() {
    let center = NotificationCenter.default
    observers.append(
      center.addObserver(
        forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main
      ) { [weak self] _ in
        self?.restartAudio()
      })
    observers.append(
      center.addObserver(
        forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
      ) { [weak self] note in
        guard
          let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
          AVAudioSession.InterruptionType(rawValue: raw) == .ended
        else { return }
        self?.restartAudio()
      })
  }

  private func restartAudio() {
    guard running else { return }
    engine.inputNode.removeTap(onBus: 0)
    if engine.isRunning { engine.stop() }
    do {
      try setUpSession()
      try startAudio()
      // a new audio format: the engine starts again with it
      makeBackend()
    } catch {
      emit("onError", ["code": "audio-capture", "message": "\(error)"])
      stop(emitEnd: true)
    }
  }

  // MARK: - engines

  private func install(_ next: SpeechBackend?) {
    let old = backend
    backend = next
    sinkLock.lock()
    sink = next
    sinkLock.unlock()
    old?.finish()
  }

  private func makeBackend() {
    generation += 1
    let gen = generation
    let lang = self.lang
    let hints = self.hints
    let alternatives = self.alternatives
    let onResult: ResultHandler = { [weak self] alts, isFinal, source in
      DispatchQueue.main.async {
        guard let self, self.running, self.generation == gen else { return }
        self.emit("onResult", ["alternatives": alts, "isFinal": isFinal, "source": source])
      }
    }
    let onError: ErrorHandler = { [weak self] code, message in
      DispatchQueue.main.async {
        guard let self, self.running, self.generation == gen else { return }
        self.emit("onError", ["code": code, "message": message])
      }
    }
    let classic = {
      guard self.running, self.generation == gen else { return }
      // a language the phone cannot listen in: the commands' language instead (the game goes on)
      let known = SFSpeechRecognizer(locale: Locale(identifier: lang)) != nil
      let use = known ? lang : self.baseLang
      self.install(
        ClassicBackend(
          lang: use, hints: hints, alternatives: alternatives, onResult: onResult, onError: onError))
      self.emit("onEngine", ["engine": "classic", "lang": use])
    }
    #if compiler(>=6.2)
      if #available(iOS 26.0, *) {
        // until the new engine is ready, the classic one listens: nothing is lost while it loads
        classic()
        Task {
          let onFail = {
            DispatchQueue.main.async {
              guard self.running, self.generation == gen else { return }
              classic()
            }
          }
          let analyzer = await AnalyzerBackend.make(
            lang: lang, hints: hints, alternatives: alternatives, onResult: onResult, onFail: onFail)
          DispatchQueue.main.async {
            guard let analyzer else { return }
            guard self.running, self.generation == gen else {
              analyzer.finish()
              return
            }
            self.install(analyzer)
            self.emit("onEngine", ["engine": "analyzer", "lang": lang])
          }
        }
        return
      }
    #endif
    classic()
  }
}

// MARK: - the classic recognizer (every iOS)

/// SFSpeechRecognizer fed by the microphone that never stops: when a task ends (a final result, a silence, Apple's
/// one-minute limit) a new one starts at once on the same audio.
final class ClassicBackend: SpeechBackend {
  private let recognizer: SFSpeechRecognizer?
  private let alternatives: Int
  private let onResult: ResultHandler
  private let onError: ErrorHandler
  private let lock = NSLock()
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var hints: [String]
  private var finished = false
  private var startedAt = Date()
  private var failures: [Date] = []

  init(
    lang: String, hints: [String], alternatives: Int, onResult: @escaping ResultHandler,
    onError: @escaping ErrorHandler
  ) {
    self.recognizer = SFSpeechRecognizer(locale: Locale(identifier: lang))
    self.hints = hints
    self.alternatives = alternatives
    self.onResult = onResult
    self.onError = onError
    DispatchQueue.main.async { self.begin() }
  }

  func append(_ buffer: AVAudioPCMBuffer) {
    lock.lock()
    let r = request
    lock.unlock()
    r?.append(buffer)
  }

  func setHints(_ hints: [String]) {
    DispatchQueue.main.async {
      self.hints = hints
      // a fresh request with the new words; the microphone goes on
      self.begin()
    }
  }

  func finish() {
    DispatchQueue.main.async {
      self.finished = true
      self.swap(nil)
    }
  }

  private func swap(_ next: SFSpeechAudioBufferRecognitionRequest?) {
    lock.lock()
    let old = request
    request = next
    lock.unlock()
    old?.endAudio()
    task?.cancel()
    task = nil
  }

  private func begin() {
    guard !finished else { return }
    guard let recognizer, recognizer.isAvailable else {
      onError("language-not-supported", "no recognizer for this language")
      return
    }
    let req = SFSpeechAudioBufferRecognitionRequest()
    req.shouldReportPartialResults = true
    req.contextualStrings = Array(hints.prefix(100))
    req.taskHint = .unspecified
    req.addsPunctuation = false
    swap(req)
    startedAt = Date()
    task = recognizer.recognitionTask(with: req) { [weak self] result, error in
      DispatchQueue.main.async {
        guard let self, !self.finished else { return }
        self.lock.lock()
        let current = self.request === req
        self.lock.unlock()
        guard current else { return }
        if let result {
          var isFinal = result.isFinal
          if #available(iOS 18.0, *), !isFinal {
            // iOS 18: the end of a sentence inside a long task
            isFinal = (result.speechRecognitionMetadata?.speechDuration ?? 0) > 0
          }
          let alts = result.transcriptions.prefix(self.alternatives)
            .map { $0.formattedString }
            .filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
          if !alts.isEmpty { self.onResult(alts, isFinal, "classic") }
          if result.isFinal {
            self.begin()
            return
          }
          // renewed at the end of a sentence, well before Apple's one-minute limit
          if isFinal && Date().timeIntervalSince(self.startedAt) > 40 {
            self.begin()
            return
          }
        }
        if error != nil {
          self.retry()
        }
      }
    }
  }

  /// A task ended with an error (often just «no speech»): a new one, calmly if it keeps failing.
  private func retry() {
    let now = Date()
    failures = failures.filter { now.timeIntervalSince($0) < 10 } + [now]
    let wait = failures.count > 5 ? 2.0 : 0.25
    DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in
      self?.begin()
    }
  }
}
