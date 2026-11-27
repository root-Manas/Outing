Pod::Spec.new do |s|
  s.name = 'OutingChatDocuments'
  s.version = '1.0.0'
  s.summary = 'System document picker and export for private Outing attachments'
  s.homepage = 'https://example.invalid/outing-chat-documents'
  s.license = { :type => 'Proprietary' }
  s.author = 'Outing'
  s.source = { :path => '.' }
  s.platform = :ios, '15.1'
  s.source_files = 'ios/*.m'
  s.dependency 'React-Core'
  s.frameworks = 'UIKit', 'UniformTypeIdentifiers'
end
