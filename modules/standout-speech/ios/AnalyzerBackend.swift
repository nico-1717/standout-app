import AVFoundation
import Foundation
import Speech

#if compiler(>=6.2)

  /// iOS 26: Apple's new on-device speech engine (SpeechAnalyzer). Two models listen to the same audio:
  /// - SpeechTranscriber, the new general model (the most accurate, but it ignores the expected words);
  /// - DictationTranscriber, the dictation model, which IS told the expected answer and the commands.
  /// Both send what they hear; the game takes whichever understands first.
  @available(iOS 26.0, *)
  final class AnalyzerBackend: SpeechBackend {
    private let analyzer: SpeechAnalyzer
    private let format: AVAudioFormat
    private let input: AsyncStream<AnalyzerInput>.Continuation
    private let lock = NSLock()
    private var finished = false
    /// audio thread only
    private var converter: AVAudioConverter?
    private var tasks: [Task<Void, Never>] = []

    private init(analyzer: SpeechAnalyzer, format: AVAudioFormat, input: AsyncStream<AnalyzerInput>.Continuation) {
      self.analyzer = analyzer
      self.format = format
      self.input = input
    }

    // MARK: - models

    private static func modules(lang: String) async -> (SpeechTranscriber?, DictationTranscriber?) {
      let wanted = Locale(identifier: lang)
      var speech: SpeechTranscriber?
      if SpeechTranscriber.isAvailable,
        let locale = await SpeechTranscriber.supportedLocale(equivalentTo: wanted)
      {
        speech = SpeechTranscriber(
          locale: locale,
          transcriptionOptions: [],
          reportingOptions: [.volatileResults, .alternativeTranscriptions],
          attributeOptions: []
        )
      }
      var dictation: DictationTranscriber?
      if let locale = await DictationTranscriber.supportedLocale(equivalentTo: wanted) {
        dictation = DictationTranscriber(
          locale: locale,
          contentHints: [],
          transcriptionOptions: [],
          reportingOptions: [.volatileResults, .alternativeTranscriptions],
          attributeOptions: []
        )
      }
      return (speech, dictation)
    }

    private static func list(_ speech: SpeechTranscriber?, _ dictation: DictationTranscriber?) -> [any SpeechModule] {
      var out: [any SpeechModule] = []
      if let speech { out.append(speech) }
      if let dictation { out.append(dictation) }
      return out
    }

    private static func context(_ hints: [String]) -> AnalysisContext {
      let context = AnalysisContext()
      context.contextualStrings[.general] = Array(hints.prefix(100))
      return context
    }

    /// The new engine can listen to this language right now (its models are on the phone).
    static func ready(lang: String) async -> Bool {
      let (speech, dictation) = await modules(lang: lang)
      let mods = list(speech, dictation)
      guard !mods.isEmpty else { return false }
      return await AssetInventory.status(forModules: mods) == .installed
    }

    /// The engine for a language, or nil: the language is not supported, or its models are not on the phone yet
    /// (then they are downloaded for next time, and the classic recognizer keeps listening).
    static func make(
      lang: String, hints: [String], alternatives: Int, onResult: @escaping ResultHandler,
      onFail: @escaping () -> Void
    ) async -> AnalyzerBackend? {
      let (speech, dictation) = await modules(lang: lang)
      let mods = list(speech, dictation)
      guard !mods.isEmpty else { return nil }
      if await AssetInventory.status(forModules: mods) != .installed {
        Task.detached {
          if let request = try? await AssetInventory.assetInstallationRequest(supporting: mods) {
            try? await request.downloadAndInstall()
          }
        }
        return nil
      }
      guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: mods) else {
        return nil
      }
      let analyzer = SpeechAnalyzer(modules: mods, options: nil)
      let (stream, continuation) = AsyncStream.makeStream(of: AnalyzerInput.self)
      let backend = AnalyzerBackend(analyzer: analyzer, format: format, input: continuation)
      do {
        try await analyzer.setContext(context(hints))
        try? await analyzer.prepareToAnalyze(in: format)
        try await analyzer.start(inputSequence: stream)
      } catch {
        continuation.finish()
        await analyzer.cancelAndFinishNow()
        return nil
      }
      if let speech {
        backend.tasks.append(
          Task {
            do {
              for try await r in speech.results {
                let alts = Self.texts(r.text, r.alternatives, alternatives)
                if !alts.isEmpty { onResult(alts, r.isFinal, "speech") }
              }
              // the results ended without being asked to: the engine stopped, the classic one takes over
              if !backend.isFinished { onFail() }
            } catch {
              // the new engine stopped working: the classic recognizer takes over
              if !backend.isFinished { onFail() }
            }
          })
      }
      if let dictation {
        backend.tasks.append(
          Task {
            do {
              for try await r in dictation.results {
                let alts = Self.texts(r.text, r.alternatives, alternatives)
                if !alts.isEmpty { onResult(alts, r.isFinal, "dictation") }
              }
              // the results ended without being asked to: the engine stopped, the classic one takes over
              if !backend.isFinished { onFail() }
            } catch {
              // the new engine stopped working: the classic recognizer takes over
              if !backend.isFinished { onFail() }
            }
          })
      }
      return backend
    }

    private static func texts(_ best: AttributedString, _ others: [AttributedString], _ max: Int) -> [String] {
      var out: [String] = []
      for a in [best] + others {
        let t = String(a.characters).trimmingCharacters(in: .whitespacesAndNewlines)
        if !t.isEmpty && !out.contains(t) { out.append(t) }
        if out.count >= max { break }
      }
      return out
    }

    private var isFinished: Bool {
      lock.lock()
      defer { lock.unlock() }
      return finished
    }

    // MARK: - SpeechBackend

    func append(_ buffer: AVAudioPCMBuffer) {
      if isFinished { return }
      guard let out = convert(buffer) else { return }
      input.yield(AnalyzerInput(buffer: out))
    }

    /// New words: never changed on a running analyzer (it can stop listening); LiveSpeech builds a new one.
    func setHints(_ hints: [String]) {}

    func finish() {
      lock.lock()
      if finished {
        lock.unlock()
        return
      }
      finished = true
      lock.unlock()
      input.finish()
      for t in tasks { t.cancel() }
      let analyzer = self.analyzer
      Task { await analyzer.cancelAndFinishNow() }
    }

    /// The microphone's format → the one the models want (usually 16 kHz mono).
    private func convert(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
      let from = buffer.format
      if from == format { return buffer }
      if converter == nil || converter?.inputFormat != from {
        converter = AVAudioConverter(from: from, to: format)
        converter?.primeMethod = .none
      }
      guard let converter else { return nil }
      let ratio = format.sampleRate / from.sampleRate
      let capacity = AVAudioFrameCount((Double(buffer.frameLength) * ratio).rounded(.up)) + 16
      guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return nil }
      var given = false
      var error: NSError?
      let status = converter.convert(to: out, error: &error) { _, outStatus in
        if given {
          outStatus.pointee = .noDataNow
          return nil
        }
        given = true
        outStatus.pointee = .haveData
        return buffer
      }
      if status == .error || error != nil { return nil }
      return out.frameLength > 0 ? out : nil
    }
  }

#endif
