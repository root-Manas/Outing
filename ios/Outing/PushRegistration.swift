import Foundation
import React
import UIKit
import UserNotifications

@objc(OutingPush)
final class OutingPush: NSObject {
  static var pendingOpen = false

  @objc(consumeNotificationOpen:rejecter:)
  func consumeNotificationOpen(_ resolve: RCTPromiseResolveBlock, rejecter: RCTPromiseRejectBlock) {
    let opened = Self.pendingOpen
    Self.pendingOpen = false
    resolve(opened)
  }

  private static var pending: ((Result<Data, Error>) -> Void)?
  private static var timeout: DispatchWorkItem?

  @objc static func requiresMainQueueSetup() -> Bool { true }
  @objc var methodQueue: DispatchQueue { .main }

  @objc(getInstallId:rejecter:)
  func getInstallId(_ resolve: RCTPromiseResolveBlock, rejecter: RCTPromiseRejectBlock) {
    let key = "outing.push.installation"
    let id = UserDefaults.standard.string(forKey: key) ?? UUID().uuidString
    UserDefaults.standard.set(id, forKey: key)
    resolve(id)
  }

  @objc(getRegistration:resolver:rejecter:)
  func getRegistration(_ prompt: Bool, resolver resolve: @escaping RCTPromiseResolveBlock,
                       rejecter reject: @escaping RCTPromiseRejectBlock) {
    let center = UNUserNotificationCenter.current()
    let register = {
      DispatchQueue.main.async {
        Self.pending = { result in
          switch result {
          case .success(let data):
            let token = data.map { String(format: "%02x", $0) }.joined()
            let environment = Bundle.main.object(forInfoDictionaryKey: "OutingAPNsEnvironment") as? String
            resolve(["token": token, "environment": environment == "development" ? "apns-sandbox" : "apns"])
          case .failure(let error):
            reject("registration_failed", "Could not register with Apple Push Notification service.", error)
          }
        }
        let timer = DispatchWorkItem {
          Self.finish(.failure(URLError(.timedOut)))
        }
        Self.timeout = timer
        DispatchQueue.main.asyncAfter(deadline: .now() + 20, execute: timer)
        UIApplication.shared.registerForRemoteNotifications()
      }
    }
    center.getNotificationSettings { settings in
      switch settings.authorizationStatus {
      case .authorized, .provisional, .ephemeral:
        register()
      case .notDetermined where prompt:
        center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
          if let error = error { reject("permission_failed", error.localizedDescription, error) }
          else if granted { register() }
          else { resolve(nil) }
        }
      default:
        resolve(nil)
      }
    }
  }

  static func finish(_ result: Result<Data, Error>) {
    timeout?.cancel()
    timeout = nil
    let callback = pending
    pending = nil
    callback?(result)
  }
}
