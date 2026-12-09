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
  /// who gets the audio now: the classic recognizer, always, and on iOS 26 the new engine too
  private var sinks: [SpeechBackend] = []
  private var classic: ClassicBackend?
  private var extra: SpeechBackend?
  /// the new engine is rebuilt for each card: a late one for an old card is thrown away
  private var extraGeneration = 0
  /// what the status line shows: audio buffers, when each model last heard something, which engines run
  private var buffers = 0
  private var lastHeard: [String: Date] = [:]
  private var engines = ""
  private var statusTimer: Timer?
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
      self.statusTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
        self?.status()
      }
    }
  }

  func update(lang: String, hints: [String]) {
    DispatchQueue.main.async {
      guard self.running else { return }
      if lang == self.lang {
        guard hints != self.hints else { return }
        self.hints = hints
        // the classic recognizer takes the new words with a new request; the new engine is rebuilt with them.
        // The audio goes on.
        self.classic?.setHints(hints)
        self.makeExtra()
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
      self.extraGeneration += 1
      self.statusTimer?.invalidate()
      self.statusTimer = nil
      self.classic?.finish()
      self.classic = nil
      self.extra?.finish()
      self.extra = nil
      self.setSinks()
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
    let targets = sinks
    buffers += 1
    sinkLock.unlock()
    for t in targets { t.append(buffer) }
  }

  private func setSinks() {
    var next: [SpeechBackend] = []
    if let classic { next.append(classic) }
    if let extra { next.append(extra) }
    sinkLock.lock()
    sinks = next
    sinkLock.unlock()
  }

  /// A short status line for the game (to see on the phone what the microphone is doing).
  private func status() {
    guard running else { return }
    sinkLock.lock()
    let n = buffers
    buffers = 0
    sinkLock.unlock()
    let now = Date()
    let ago = lastHeard.sorted { $0.key < $1.key }.map { "\($0.key) \(Int(now.timeIntervalSince($0.value)))s" }
    let line = ([engines, n > 0 ? "audio ok" : "NO AUDIO"] + ago).joined(separator: " · ")
    emit("onDebug", ["line": line])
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

  /// A new language (or a new audio format): a new classic recognizer, and on iOS 26 a new engine next to it.
  private func makeBackend() {
    generation += 1
    let gen = generation
    let lang = self.lang
    let onResult: ResultHandler = { [weak self] alts, isFinal, source in
      DispatchQueue.main.async {
        guard let self, self.running, self.generation == gen else { return }
        self.lastHeard[source] = Date()
        self.emit("onResult", ["alternatives": alts, "isFinal": isFinal, "source": source])
      }
    }
    let onError: ErrorHandler = { [weak self] code, message in
      DispatchQueue.main.async {
        guard let self, self.running, self.generation == gen else { return }
        self.emit("onError", ["code": code, "message": message])
      }
    }
    self.onResult = onResult
    classic?.finish()
    // a language the phone cannot listen in: the commands' language instead (the game goes on)
    let known = SFSpeechRecognizer(locale: Locale(identifier: lang)) != nil
    let use = known ? lang : baseLang
    classic = ClassicBackend(
      lang: use, hints: hints, alternatives: alternatives, onResult: onResult, onError: onError)
    engines = "classic \(use)"
    setSinks()
    makeExtra()
  }

  private var onResult: ResultHandler?

  /// iOS 26: Apple's new engine, NEXT TO the classic recognizer (both hear the same audio; the game takes whichever
  /// understands first). Rebuilt for each card with its words. If it does not work, the classic one is still there.
  private func makeExtra() {
    extraGeneration += 1
    let agen = extraGeneration
    extra?.finish()
    extra = nil
    setSinks()
    #if compiler(>=6.2)
      if #available(iOS 26.0, *), let onResult {
        let lang = self.lang
        let hints = self.hints
        let alternatives = self.alternatives
        let onFail = {
          DispatchQueue.main.async {
            guard self.running, self.extraGeneration == agen else { return }
            self.extra?.finish()
            self.extra = nil
            self.setSinks()
            self.engines = self.engines.replacingOccurrences(of: " + iOS26", with: "") + " (iOS26 failed)"
          }
        }
        Task {
          let analyzer = await AnalyzerBackend.make(
            lang: lang, hints: hints, alternatives: alternatives, onResult: onResult, onFail: onFail)
          DispatchQueue.main.async {
            guard let analyzer else {
              if self.running && self.extraGeneration == agen && !self.engines.contains("iOS26") {
                self.engines += " (iOS26 not ready)"
              }
              return
            }
            guard self.running, self.extraGeneration == agen else {
              analyzer.finish()
              return
            }
            self.extra = analyzer
            self.setSinks()
            if let r = self.engines.range(of: " (iOS26") { self.engines = String(self.engines[..<r.lowerBound]) }
            if !self.engines.contains(" + iOS26") { self.engines += " + iOS26" }
          }
        }
      }
    #endif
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
