import ExpoModulesCore

/// What the game asks when it turns the microphone on.
struct StartOptions: Record {
  @Field var lang: String = "en-US"
  @Field var hints: [String] = []
  @Field var alternatives: Int = 5
}

/// The microphone of the hands-free flashcard game.
///
/// Unlike a recognizer that is opened and closed for every sentence, this one keeps the audio running for the whole
/// game: the language and the expected words change WITHOUT touching the audio, so the voice reading the cards is never
/// cut or distorted, and nothing said in between is lost. On iOS 26 it uses Apple's new SpeechAnalyzer (on the phone,
/// better with short words); before iOS 26, or for a language it does not know, the classic SFSpeechRecognizer.
public class StandoutSpeechModule: Module {
  private var live: LiveSpeech?

  public func definition() -> ModuleDefinition {
    Name("StandoutSpeech")

    Events("onResult", "onStart", "onEnd", "onError", "onEngine", "onDebug")

    Function("isAvailable") { () -> Bool in
      return true
    }

    /// Which engine a language would use now: "analyzer" (iOS 26) or "classic".
    AsyncFunction("engineFor") { (lang: String) async -> String in
      return await LiveSpeech.engineFor(lang)
    }

    Function("start") { (options: StartOptions) in
      self.live?.stop(emitEnd: false)
      let live = LiveSpeech { [weak self] name, body in
        self?.sendEvent(name, body)
      }
      self.live = live
      live.start(
        lang: options.lang,
        hints: options.hints,
        alternatives: max(1, min(10, options.alternatives))
      )
    }

    Function("update") { (lang: String, hints: [String]) in
      self.live?.update(lang: lang, hints: hints)
    }

    Function("stop") {
      self.live?.stop(emitEnd: true)
      self.live = nil
    }

    OnDestroy {
      self.live?.stop(emitEnd: false)
      self.live = nil
    }
  }
}
