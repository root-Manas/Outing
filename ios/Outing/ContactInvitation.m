#import <ContactsUI/ContactsUI.h>
#import <MessageUI/MessageUI.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTUtils.h>

@interface OutingContactInvitation : NSObject <RCTBridgeModule, CNContactPickerDelegate, MFMessageComposeViewControllerDelegate>
@property(nonatomic, copy) RCTPromiseResolveBlock resolve;
@property(nonatomic, copy) NSString *invitation;
@end

@implementation OutingContactInvitation
RCT_EXPORT_MODULE()
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }

RCT_EXPORT_METHOD(open:(NSString *)message resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  UIViewController *presenter = RCTPresentedViewController();
  if (!presenter || self.resolve || ![MFMessageComposeViewController canSendText]) {
    reject(@"INVITE_UNAVAILABLE", @"Text invitations are unavailable on this device right now.", nil);
    return;
  }
  self.resolve = resolve;
  self.invitation = message;
  CNContactPickerViewController *picker = [CNContactPickerViewController new];
  picker.delegate = self;
  picker.displayedPropertyKeys = @[CNContactPhoneNumbersKey];
  picker.predicateForEnablingContact = [NSPredicate predicateWithFormat:@"phoneNumbers.@count > 0"];
  picker.predicateForSelectionOfContact = [NSPredicate predicateWithValue:NO];
  picker.predicateForSelectionOfProperty = [NSPredicate predicateWithFormat:@"key == %@", CNContactPhoneNumbersKey];
  [presenter presentViewController:picker animated:NO completion:nil];
}

- (void)finish:(BOOL)sent {
  RCTPromiseResolveBlock resolve = self.resolve;
  self.resolve = nil;
  self.invitation = nil;
  if (resolve) resolve(@(sent));
}
- (void)contactPickerDidCancel:(CNContactPickerViewController *)picker { [self finish:NO]; }
- (void)contactPicker:(CNContactPickerViewController *)picker didSelectContactProperty:(CNContactProperty *)property {
  if (![property.value isKindOfClass:CNPhoneNumber.class]) { [self finish:NO]; return; }
  NSString *number = ((CNPhoneNumber *)property.value).stringValue;
  UIViewController *presenter = picker.presentingViewController;
  void (^compose)(void) = ^{
    UIViewController *host = presenter ?: RCTPresentedViewController();
    if (!host || !self.resolve || ![MFMessageComposeViewController canSendText]) { [self finish:NO]; return; }
    MFMessageComposeViewController *composer = [MFMessageComposeViewController new];
    composer.recipients = @[number];
    composer.body = self.invitation;
    composer.messageComposeDelegate = self;
    [host presentViewController:composer animated:NO completion:nil];
  };
  if (picker.isBeingDismissed && picker.transitionCoordinator) {
    if ([picker.transitionCoordinator animateAlongsideTransition:nil completion:^(id<UIViewControllerTransitionCoordinatorContext> context) { compose(); }]) return;
  }
  if (presenter.presentedViewController == picker) [picker dismissViewControllerAnimated:NO completion:compose];
  else dispatch_async(dispatch_get_main_queue(), compose);
}
- (void)messageComposeViewController:(MFMessageComposeViewController *)controller didFinishWithResult:(MessageComposeResult)result {
  [controller dismissViewControllerAnimated:NO completion:^{ [self finish:result == MessageComposeResultSent]; }];
}
@end
