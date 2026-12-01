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

RCT_EXPORT_METHOD(requestCameraAccess:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  AVAuthorizationStatus status = [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeVideo];
  if (status == AVAuthorizationStatusNotDetermined) {
    [AVCaptureDevice requestAccessForMediaType:AVMediaTypeVideo completionHandler:^(BOOL granted) {
      resolve(granted ? @"granted" : @"blocked");
    }];
  } else {
    resolve(status == AVAuthorizationStatusAuthorized ? @"granted" : @"blocked");
  }
}

- (NSURL *)directory {
  return [[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES] URLByAppendingPathComponent:@"outing-post-media" isDirectory:YES];
}

RCT_EXPORT_METHOD(discard:(NSString *)uri) {
  NSURL *file = [NSURL URLWithString:uri];
  if (file.isFileURL && [file.URLByDeletingLastPathComponent.path isEqualToString:self.directory.path])
    [[NSFileManager defaultManager] removeItemAtURL:file error:nil];
}

RCT_EXPORT_METHOD(prepare:(NSString *)source kind:(NSString *)kind filter:(NSString *)filter resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  if (![filter isEqualToString:@"Original"]) { reject(@"MEDIA_EXPORT", @"Use the photo editor for filters.", nil); return; }
  [self exportMedia:source kind:kind filter:nil dimension:1600 region:CGRectMake(0,0,1,1) resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(preview:(NSString *)source kind:(NSString *)kind resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self exportMedia:source kind:[kind isEqualToString:@"video"] ? @"poster" : @"image" filter:nil dimension:640 region:CGRectMake(0,0,1,1) resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(edit:(NSString *)source filter:(NSArray<NSNumber *> *)filter x:(double)x y:(double)y width:(double)width height:(double)height thumbnail:(BOOL)thumbnail resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  if (filter.count != 12) { reject(@"MEDIA_EXPORT", @"Invalid color matrix.", nil); return; }
  [self exportMedia:source kind:@"image" filter:filter dimension:(thumbnail ? 144 : 1600) region:CGRectMake(x,y,width,height) resolve:resolve reject:reject];
}

- (void)exportMedia:(NSString *)source kind:(NSString *)kind filter:(NSArray<NSNumber *> *)filter dimension:(NSInteger)dimension region:(CGRect)region resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  NSURL *input = [NSURL URLWithString:source];
  if (!input.isFileURL) { reject(@"MEDIA_EXPORT", @"Invalid media file.", nil); return; }
  NSFileManager *files = NSFileManager.defaultManager;
  [files createDirectoryAtURL:self.directory withIntermediateDirectories:YES attributes:nil error:nil];
  for (NSURL *file in [files contentsOfDirectoryAtURL:self.directory includingPropertiesForKeys:@[NSURLContentModificationDateKey] options:0 error:nil]) {
    NSDate *date;
    if ([file getResourceValue:&date forKey:NSURLContentModificationDateKey error:nil] && date.timeIntervalSinceNow < -86400) [files removeItemAtURL:file error:nil];
  }
  BOOL photo = [kind isEqualToString:@"image"];
  NSURL *output = [[self.directory URLByAppendingPathComponent:NSUUID.UUID.UUIDString] URLByAppendingPathExtension:[kind isEqualToString:@"video"] ? @"mp4" : @"jpg"];
  if ([kind isEqualToString:@"poster"]) {
    AVAssetImageGenerator *generator = [AVAssetImageGenerator assetImageGeneratorWithAsset:[AVURLAsset URLAssetWithURL:input options:nil]];
    generator.appliesPreferredTrackTransform = YES;
    generator.maximumSize = CGSizeMake(dimension, dimension);
    NSError *error = nil;
    CGImageRef frame = [generator copyCGImageAtTime:kCMTimeZero actualTime:NULL error:&error];
    if (!frame) { reject(@"MEDIA_EXPORT", @"Unable to read video frame.", error); return; }
    NSData *jpeg = UIImageJPEGRepresentation([UIImage imageWithCGImage:frame], 0.80);
    CGImageRelease(frame);
    if (![jpeg writeToURL:output options:NSDataWritingAtomic error:&error]) { reject(@"MEDIA_EXPORT", @"Unable to save video preview.", error); return; }
    resolve(output.absoluteString);
    return;
  }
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
    if (filter) {
      NSMutableDictionary *vectors = [NSMutableDictionary dictionary];
      NSArray *keys = @[@"inputRVector", @"inputGVector", @"inputBVector"];
      for (NSInteger row = 0; row < 3; row++) {
        NSInteger offset = row * 4;
        vectors[keys[row]] = [CIVector vectorWithX:filter[offset].doubleValue Y:filter[offset+1].doubleValue Z:filter[offset+2].doubleValue W:0];
      }
      vectors[@"inputBiasVector"] = [CIVector vectorWithX:filter[3].doubleValue/255 Y:filter[7].doubleValue/255 Z:filter[11].doubleValue/255 W:0];
      render = [render imageByApplyingFilter:@"CIColorMatrix" withInputParameters:vectors];
    }
    render = [render imageByCompositingOverImage:[[CIImage imageWithColor:CIColor.whiteColor] imageByCroppingToRect:render.extent]];
    static CIContext *context;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
      CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
      context = [CIContext contextWithOptions:@{kCIContextWorkingColorSpace:(__bridge id)space, kCIContextOutputColorSpace:(__bridge id)space}];
      CGColorSpaceRelease(space);
    });
    CGImageRef baked = [context createCGImage:render fromRect:render.extent];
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
