Pod::Spec.new do |s|
  s.name           = 'StandoutSpeech'
  s.version        = '1.0.0'
  s.summary        = 'Listening for the hands-free flashcard game'
  s.description    = 'One microphone that stays on for the whole game: Apple SpeechAnalyzer on iOS 26, SFSpeechRecognizer before.'
  s.author         = 'Standout'
  s.homepage       = 'https://github.com/nico-1717/standout-app'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,swift}"
end
