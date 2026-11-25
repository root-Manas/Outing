#import <React/RCTBridgeModule.h>
#import <React/RCTUtils.h>
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static const NSUInteger MaxDocumentBytes = 8 * 1024 * 1024;

@interface OutingChatDocuments : NSObject <RCTBridgeModule, UIDocumentPickerDelegate>
@property(nonatomic, copy) RCTPromiseResolveBlock resolve;
@property(nonatomic, copy) RCTPromiseRejectBlock reject;
@property(nonatomic, strong) NSURL *exportDirectory;
@end

@implementation OutingChatDocuments
RCT_EXPORT_MODULE(OutingChatDocuments)
+ (BOOL)requiresMainQueueSetup { return NO; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }

- (BOOL)begin:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  if (self.resolve || !RCTPresentedViewController()) {
    reject(@"document_busy", @"The document picker is unavailable.", nil);
    return NO;
  }
  self.resolve = resolve;
  self.reject = reject;
  return YES;
}

- (void)finish:(id)value error:(NSError *)error {
  RCTPromiseResolveBlock resolve = self.resolve;
  RCTPromiseRejectBlock reject = self.reject;
  self.resolve = nil;
  self.reject = nil;
  if (self.exportDirectory) {
    [[NSFileManager defaultManager] removeItemAtURL:self.exportDirectory error:nil];
    self.exportDirectory = nil;
  }
  if (error && reject) reject(@"document_io", error.localizedDescription, error);
  else if (resolve) resolve(value);
}

- (void)present:(UIDocumentPickerViewController *)picker {
  UIViewController *presenter = RCTPresentedViewController();
  if (!presenter) {
    [self finish:nil error:[NSError errorWithDomain:@"OutingChatDocuments" code:1 userInfo:@{NSLocalizedDescriptionKey:@"The document picker is unavailable."}]];
    return;
  }
  picker.delegate = self;
  [presenter presentViewController:picker animated:YES completion:nil];
}

RCT_EXPORT_METHOD(pick:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  if (![self begin:resolve reject:reject]) return;
  [self present:[[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[UTTypeData] asCopy:NO]];
}

RCT_EXPORT_METHOD(save:(NSString *)name encoded:(NSString *)encoded resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  if (![self begin:resolve reject:reject]) return;
  NSURL *directory = [[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES] URLByAppendingPathComponent:NSUUID.UUID.UUIDString isDirectory:YES];
  self.exportDirectory = directory;
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    NSError *error = nil;
    NSData *data = [[NSData alloc] initWithBase64EncodedString:encoded options:0];
    NSString *filename = name.lastPathComponent;
    if (filename.length == 0 || [filename isEqualToString:@"."] || [filename isEqualToString:@".."]) filename = @"document";
    NSURL *file = [directory URLByAppendingPathComponent:filename isDirectory:NO];
    if (!data || data.length > MaxDocumentBytes) {
      error = [NSError errorWithDomain:@"OutingChatDocuments" code:2 userInfo:@{NSLocalizedDescriptionKey:@"Choose a document up to 8 MB."}];
    } else if ([[NSFileManager defaultManager] createDirectoryAtURL:directory withIntermediateDirectories:NO attributes:nil error:&error]) {
      [data writeToURL:file options:NSDataWritingAtomic | NSDataWritingFileProtectionComplete error:&error];
    }
    dispatch_async(dispatch_get_main_queue(), ^{
      if (error) [self finish:nil error:error];
      else [self present:[[UIDocumentPickerViewController alloc] initForExportingURLs:@[file] asCopy:YES]];
    });
  });
}

- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller {
  [self finish:nil error:nil];
}

- (void)documentPicker:(UIDocumentPickerViewController *)controller didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls {
  NSURL *url = urls.firstObject;
  if (!url || self.exportDirectory) {
    [self finish:url ? @YES : nil error:nil];
    return;
  }
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    BOOL scoped = [url startAccessingSecurityScopedResource];
    NSError *coordinationError = nil;
    __block NSError *readError = nil;
    __block NSString *encoded = nil;
    NSFileCoordinator *coordinator = [[NSFileCoordinator alloc] initWithFilePresenter:nil];
    [coordinator coordinateReadingItemAtURL:url options:0 error:&coordinationError byAccessor:^(NSURL *file) {
      NSInputStream *stream = [NSInputStream inputStreamWithURL:file];
      if (!stream) {
        readError = [NSError errorWithDomain:@"OutingChatDocuments" code:3 userInfo:@{NSLocalizedDescriptionKey:@"Could not open this document."}];
        return;
      }
      NSMutableData *data = [NSMutableData data];
      uint8_t buffer[32768];
      [stream open];
      NSInteger count;
      while ((count = [stream read:buffer maxLength:sizeof(buffer)]) > 0) {
        if (data.length + (NSUInteger)count > MaxDocumentBytes) {
          readError = [NSError errorWithDomain:@"OutingChatDocuments" code:2 userInfo:@{NSLocalizedDescriptionKey:@"Choose a document up to 8 MB."}];
          break;
        }
        [data appendBytes:buffer length:(NSUInteger)count];
      }
      if (count < 0) readError = stream.streamError;
      [stream close];
      if (!readError) encoded = [data base64EncodedStringWithOptions:0];
    }];
    if (scoped) [url stopAccessingSecurityScopedResource];
    dispatch_async(dispatch_get_main_queue(), ^{
      [self finish:encoded ? @{@"name":url.lastPathComponent, @"base64":encoded} : nil error:readError ?: coordinationError];
    });
  });
}
@end
