import SwiftUI
import Capacitor
import AuthenticationServices

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        SidelineBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

// The app's own plugins, registered before the page loads so the game sees them as window.Capacitor.Plugins.X.
class SidelineBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(SignInWithApplePlugin())
    }
}

// Sign in with Apple for friend records (src/online/account.ts). The game passes the SHA-256 of a one-time nonce and asks
// for no scopes (no name, no email); it gets back Apple's identity token (handed to Firebase with the raw nonce) and the
// authorization code (used to revoke the sign-in when the account is deleted).
@objc(SignInWithApplePlugin)
public class SignInWithApplePlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "SignInWithApplePlugin"
    public let jsName = "SignInWithApple"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise)
    ]
    private var pending: CAPPluginCall?

    @objc func authorize(_ call: CAPPluginCall) {
        let request = ASAuthorizationAppleIDProvider().createRequest()
        request.requestedScopes = []
        request.nonce = call.getString("nonce")
        request.state = call.getString("state")
        if let old = pending { old.reject("Replaced by a new sign-in", "user-cancelled") }
        pending = call
        DispatchQueue.main.async {
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.webView?.window ?? UIWindow()
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = pending else { return }
        pending = nil
        guard let cred = authorization.credential as? ASAuthorizationAppleIDCredential,
              let token = cred.identityToken.flatMap({ String(data: $0, encoding: .utf8) }) else {
            call.reject("No identity token", "apple/no-token")
            return
        }
        let code = cred.authorizationCode.flatMap({ String(data: $0, encoding: .utf8) }) ?? ""
        call.resolve(["response": ["identityToken": token, "authorizationCode": code, "user": cred.user]])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let call = pending else { return }
        pending = nil
        let ns = error as NSError
        call.reject(ns.localizedDescription, ns.code == ASAuthorizationError.canceled.rawValue ? "user-cancelled" : String(ns.code))
    }
}
