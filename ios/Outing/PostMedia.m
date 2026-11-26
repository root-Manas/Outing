#import <React/RCTBridgeModule.h>
#import <AVFoundation/AVFoundation.h>
#import <CoreImage/CoreImage.h>
#import <ImageIO/ImageIO.h>
#import <UIKit/UIKit.h>

@interface OutingPostMedia : NSObject <RCTBridgeModule>
@end

@implementation OutingPostMedia
RCT_EXPORT_MODULE();
+ (BOOL)requiresMainQueueSetup { return NO; }

- (NSURL *)directory {
  return [[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES] URLByAppendingPathComponent:@"outing-post-media" isDirectory:YES];
}

RCT_EXPORT_METHOD(discard:(NSString *)uri) {
  NSURL *file = [NSURL URLWithString:uri];
  if (file.isFileURL && [file.URLByDeletingLastPathComponent.path isEqualToString:self.directory.path])
    [[NSFileManager defaultManager] removeItemAtURL:file error:nil];
}

RCT_EXPORT_METHOD(prepare:(NSString *)source kind:(NSString *)kind filter:(NSString *)filter resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self exportMedia:source kind:kind filter:filter dimension:1600 region:CGRectMake(0,0,1,1) resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(edit:(NSString *)source filter:(NSString *)filter x:(double)x y:(double)y width:(double)width height:(double)height thumbnail:(BOOL)thumbnail resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self exportMedia:source kind:@"image" filter:filter dimension:(thumbnail ? 144 : 1600) region:CGRectMake(x,y,width,height) resolve:resolve reject:reject];
}

- (void)exportMedia:(NSString *)source kind:(NSString *)kind filter:(NSString *)filter dimension:(NSInteger)dimension region:(CGRect)region resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  NSURL *input = [NSURL URLWithString:source];
  if (!input.isFileURL) { reject(@"MEDIA_EXPORT", @"Invalid media file.", nil); return; }
  NSFileManager *files = NSFileManager.defaultManager;
  [files createDirectoryAtURL:self.directory withIntermediateDirectories:YES attributes:nil error:nil];
  for (NSURL *file in [files contentsOfDirectoryAtURL:self.directory includingPropertiesForKeys:@[NSURLContentModificationDateKey] options:0 error:nil]) {
    NSDate *date;
    if ([file getResourceValue:&date forKey:NSURLContentModificationDateKey error:nil] && date.timeIntervalSinceNow < -86400) [files removeItemAtURL:file error:nil];
  }
  BOOL photo = [kind isEqualToString:@"image"];
  NSURL *output = [[self.directory URLByAppendingPathComponent:NSUUID.UUID.UUIDString] URLByAppendingPathExtension:photo ? @"jpg" : @"mp4"];
  if (photo) {
    CGImageSourceRef src = CGImageSourceCreateWithURL((__bridge CFURLRef)input, NULL);
    if (!src) { reject(@"MEDIA_EXPORT", @"Invalid photo.", nil); return; }
    NSDictionary *options = @{(id)kCGImageSourceCreateThumbnailFromImageAlways:@YES,
                              (id)kCGImageSourceCreateThumbnailWithTransform:@YES, (id)kCGImageSourceThumbnailMaxPixelSize:@(dimension)};
    CGImageRef image = CGImageSourceCreateThumbnailAtIndex(src, 0, (__bridge CFDictionaryRef)options);
    CFRelease(src);
    if (!image) { reject(@"MEDIA_EXPORT", @"Unreadable photo.", nil); return; }
    if (!CGRectEqualToRect(region, CGRectMake(0,0,1,1))) {
      CGFloat iw=CGImageGetWidth(image), ih=CGImageGetHeight(image);
      CGRect rect=CGRectIntersection(CGRectMake(0,0,iw,ih), CGRectIntegral(CGRectMake(iw*region.origin.x,ih*region.origin.y,iw*region.size.width,ih*region.size.height)));
      CGImageRef section=CGRectIsEmpty(rect) ? NULL : CGImageCreateWithImageInRect(image,rect);
      CGImageRelease(image);
      if (!section) { reject(@"MEDIA_EXPORT", @"Invalid photo crop.", nil); return; }
      image=section;
    }
    CIImage *render = [CIImage imageWithCGImage:image];
    CGImageRelease(image);
    if ([filter isEqualToString:@"Mono"] || [filter isEqualToString:@"Vivid"])
      render = [render imageByApplyingFilter:@"CIColorControls" withInputParameters:@{ kCIInputSaturationKey:[filter isEqualToString:@"Mono"] ? @0 : @1.55 }];
    else if ([filter isEqualToString:@"Warm"])
      render = [render imageByApplyingFilter:@"CIColorMatrix" withInputParameters:@{@"inputRVector":[CIVector vectorWithX:1.10 Y:0 Z:0 W:0], @"inputGVector":[CIVector vectorWithX:0 Y:1.02 Z:0 W:0], @"inputBVector":[CIVector vectorWithX:0 Y:0 Z:0.87 W:0]}];
    render = [render imageByCompositingOverImage:[[CIImage imageWithColor:CIColor.whiteColor] imageByCroppingToRect:render.extent]];
    CGImageRef baked = [[CIContext contextWithOptions:nil] createCGImage:render fromRect:render.extent];
    if (!baked) { reject(@"MEDIA_EXPORT", @"Could not render photo.", nil); return; }
    NSData *jpeg = UIImageJPEGRepresentation([UIImage imageWithCGImage:baked], 0.86);
    CGImageRelease(baked);
    NSError *err = nil;
    if (![jpeg writeToURL:output options:NSDataWritingAtomic error:&err]) { reject(@"MEDIA_EXPORT", @"Could not save photo.", err); return; }
    resolve(output.absoluteString);
    return;
  }
  AVURLAsset *asset = [AVURLAsset URLAssetWithURL:input options:nil];
  AVMutableComposition *composition = [AVMutableComposition composition];
  for (AVAssetTrack *track in asset.tracks) {
    if (![track.mediaType isEqualToString:AVMediaTypeVideo] && ![track.mediaType isEqualToString:AVMediaTypeAudio]) continue;
    AVMutableCompositionTrack *dest = [composition addMutableTrackWithMediaType:track.mediaType preferredTrackID:kCMPersistentTrackID_Invalid];
    NSError *copyError = nil;
    if (![dest insertTimeRange:track.timeRange ofTrack:track atTime:track.timeRange.start error:&copyError]) { reject(@"MEDIA_EXPORT", @"Unsupported video.", copyError); return; }
    dest.preferredTransform = track.preferredTransform;
  }
  AVAssetExportSession *exporter = [[AVAssetExportSession alloc] initWithAsset:composition presetName:AVAssetExportPresetPassthrough];
  if (![exporter.supportedFileTypes containsObject:AVFileTypeMPEG4]) { reject(@"MEDIA_EXPORT", @"Unsupported video format.", nil); return; }
  exporter.outputURL = output;
  exporter.outputFileType = AVFileTypeMPEG4;
  exporter.metadata = @[];
  [exporter exportAsynchronouslyWithCompletionHandler:^{
    if (exporter.status == AVAssetExportSessionStatusCompleted) resolve(output.absoluteString);
    else { [files removeItemAtURL:output error:nil]; reject(@"MEDIA_EXPORT", @"Unable to prepare video.", exporter.error); }
  }];
}
@end
