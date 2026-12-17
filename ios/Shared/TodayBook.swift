import Foundation
import Security

/// The widget's key to today's book.
///
/// The widget runs in its own process and cannot see the app's web-view
/// cookie, so the app asks the salon for a widget key once, from inside the
/// signed-in page (src/api.js, POST /api/app/widget-key), and leaves it in the
/// keychain where the widget can read it. The key reads today's book and
/// nothing else, and dies with the owner's sessions.
///
/// Both targets list one shared keychain group and nothing else, so an item
/// added without naming a group lands in that group and both can see it.
struct WidgetKey: Codable, Equatable {
    var host: String
    var key: String

    private static var item: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.kairobookings.kairo.widget",
         kSecAttrAccount as String: "today"]
    }

    static func load() -> WidgetKey? {
        var query = item
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &out) == errSecSuccess,
              let data = out as? Data else { return nil }
        return try? JSONDecoder().decode(WidgetKey.self, from: data)
    }

    func save() {
        guard let data = try? JSONEncoder().encode(self) else { return }
        SecItemDelete(Self.item as CFDictionary)
        var add = Self.item
        add[kSecValueData as String] = data
        // Readable while the phone is locked, after the first unlock since it
        // was switched on: a Home Screen widget refreshes in a pocket.
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }

    static func clear() {
        SecItemDelete(item as CFDictionary)
    }
}

/// Today's book as the salon sends it (GET /api/app/today).
struct TodayBook: Codable, Hashable {
    struct Booking: Codable, Hashable, Identifiable {
        let id: Int
        let startMin: Int
        let endMin: Int
        let startsAt: Double          // milliseconds since 1970
        let endsAt: Double
        let client: String            // "Mia T."
        let service: String
        let staff: String
        let color: String             // the team member's colour, "#a1b2c3", or ""
        let status: String

        var start: Date { Date(timeIntervalSince1970: startsAt / 1000) }
        var end: Date { Date(timeIntervalSince1970: endsAt / 1000) }
    }

    struct Tomorrow: Codable, Hashable {
        let date: String
        let count: Int
        let firstAt: Double?

        var first: Date? { firstAt.map { Date(timeIntervalSince1970: $0 / 1000) } }
    }

    let salon: String
    let tz: String
    let date: String                  // the salon's today, "2026-12-17"
    let now: Double
    let appointments: [Booking]
    let total: Int
    let tomorrow: Tomorrow

    var zone: TimeZone { TimeZone(identifier: tz) ?? .current }

    /// "10:30 AM", in the salon's own clock and the phone's own 12/24-hour choice.
    func time(_ date: Date) -> String {
        var style = Date.FormatStyle(date: .omitted, time: .shortened)
        style.timeZone = zone
        return date.formatted(style)
    }

    /// Bookings still to come, the one in the chair first.
    func ahead(of now: Date) -> [Booking] {
        appointments.filter { $0.end > now }
    }

    func inChair(at now: Date) -> Booking? {
        appointments.first { $0.start <= now && $0.end > now }
    }

    func done(by now: Date) -> Int {
        appointments.filter { $0.end <= now }.count
    }

    /// Every moment the widget should look different: each start and each end.
    var changes: [Date] {
        appointments.flatMap { [$0.start, $0.end] }
    }
}

enum TodayFetch {
    enum Outcome {
        case book(TodayBook)
        case signedOut
        case unreachable
    }

    static let decoder: JSONDecoder = {
        let d = JSONDecoder()
        d.keyDecodingStrategy = .convertFromSnakeCase
        return d
    }()

    static func load() async -> Outcome {
        guard let saved = WidgetKey.load(),
              saved.host.hasSuffix(".kairobookings.com"),
              let url = URL(string: "https://\(saved.host)/api/app/today") else { return .signedOut }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.setValue("Bearer \(saved.key)", forHTTPHeaderField: "Authorization")
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            switch (response as? HTTPURLResponse)?.statusCode ?? 0 {
            case 200:
                return .book(try decoder.decode(TodayBook.self, from: data))
            case 401:
                // Retired: signed out everywhere, or the password changed. The
                // app mints a fresh key the next time it is opened signed in.
                WidgetKey.clear()
                return .signedOut
            default:
                return .unreachable
            }
        } catch {
            return .unreachable
        }
    }

    /// Signing out on the phone: the salon forgets the key, then the phone does.
    static func revoke() {
        guard let saved = WidgetKey.load() else { return }
        WidgetKey.clear()
        guard let url = URL(string: "https://\(saved.host)/api/app/widget-key") else { return }
        var request = URLRequest(url: url, timeoutInterval: 15)
        request.httpMethod = "DELETE"
        request.setValue("Bearer \(saved.key)", forHTTPHeaderField: "Authorization")
        URLSession.shared.dataTask(with: request).resume()
    }
}
