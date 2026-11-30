#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(OutingPush, NSObject)
RCT_EXTERN_METHOD(consumeNotificationOpen:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(getInstallId:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(getRegistration:(BOOL)prompt resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end
