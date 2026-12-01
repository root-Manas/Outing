#import <React/RCTBridgeModule.h>
#import <CoreLocation/CoreLocation.h>

@interface OutingVenueSearch : NSObject <RCTBridgeModule>
@end

@implementation OutingVenueSearch
RCT_EXPORT_MODULE();
+ (BOOL)requiresMainQueueSetup { return NO; }

RCT_EXPORT_METHOD(locationPermissionStatus:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  dispatch_async(dispatch_get_main_queue(), ^{
    CLAuthorizationStatus status = [[CLLocationManager new] authorizationStatus];
    if (status == kCLAuthorizationStatusAuthorizedAlways || status == kCLAuthorizationStatusAuthorizedWhenInUse) resolve(@"granted");
    else if (status == kCLAuthorizationStatusNotDetermined) resolve(@"denied");
    else resolve(@"blocked");
  });
}

RCT_EXPORT_METHOD(search:(NSString *)query resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  dispatch_async(dispatch_get_main_queue(), ^{
    CLGeocoder *geocoder = [CLGeocoder new];
    [geocoder geocodeAddressString:query completionHandler:^(NSArray<CLPlacemark *> *places, NSError *error) {
      if (error && error.code != kCLErrorGeocodeFoundNoResult) {
        reject(@"VENUE_LOOKUP", error.localizedDescription, error);
        return;
      }
      NSMutableArray *results = [NSMutableArray array];
      for (CLPlacemark *place in places) {
        if (!place.location || !place.name.length) continue;
        NSMutableOrderedSet *parts = [NSMutableOrderedSet orderedSetWithObject:place.name];
        for (NSString *part in @[place.thoroughfare ?: @"", place.locality ?: @"", place.administrativeArea ?: @"", place.country ?: @""]) {
          if (part.length) [parts addObject:part];
        }
        CLLocationCoordinate2D point = place.location.coordinate;
        [results addObject:@{@"label": [parts.array componentsJoinedByString:@", "], @"latitude": @(point.latitude), @"longitude": @(point.longitude)}];
        if (results.count >= 4) break;
      }
      resolve(results);
    }];
  });
}
@end
