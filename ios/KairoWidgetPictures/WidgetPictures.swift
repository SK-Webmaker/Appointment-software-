import SwiftUI
import WidgetKit
import XCTest

/// Pictures of the widget, drawn by the widget's own SwiftUI views.
///
/// Nobody on this project has a Mac, so this is how the widget gets looked at
/// before it ships: CI runs it on the simulator and keeps the PNGs. It checks
/// nothing; it draws. Set WIDGET_PICTURES (TEST_RUNNER_WIDGET_PICTURES to
/// xcodebuild) to say where they go.
@MainActor
final class WidgetPictures: XCTestCase {
    func testDrawTheWidget() throws {
        let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["WIDGET_PICTURES"] ?? NSTemporaryDirectory())
        try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
        for scheme in [ColorScheme.light, .dark] {
            let name = scheme == .dark ? "dark" : "light"
            try save(HomeScreen(book: Self.book, now: Self.now).environment(\.colorScheme, scheme),
                     to: out.appendingPathComponent("home-\(name).png"))
        }
        try save(HomeScreen(book: Self.quiet, now: Self.now).environment(\.colorScheme, .light),
                 to: out.appendingPathComponent("home-quiet.png"))
        try save(LockScreen(book: Self.book, now: Self.now), to: out.appendingPathComponent("lock.png"))
    }

    private func save<V: View>(_ view: V, to url: URL) throws {
        let renderer = ImageRenderer(content: view)
        renderer.scale = 3
        let data = try XCTUnwrap(renderer.uiImage?.pngData(), "nothing was drawn for \(url.lastPathComponent)")
        try data.write(to: url)
    }

    // A Thursday at 10:40, one client in the chair.
    static let now: Date = {
        var c = DateComponents(); c.year = 2026; c.month = 12; c.day = 17; c.hour = 10; c.minute = 40
        return Calendar.current.date(from: c)!
    }()

    static func at(_ min: Int) -> Double {
        Calendar.current.startOfDay(for: now).addingTimeInterval(Double(min) * 60).timeIntervalSince1970 * 1000
    }

    static func b(_ id: Int, _ s: Int, _ e: Int, _ client: String, _ service: String, _ staff: String, _ color: String) -> TodayBook.Booking {
        .init(id: id, startMin: s, endMin: e, startsAt: at(s), endsAt: at(e), client: client, service: service,
              staff: staff, color: color, status: "booked")
    }

    static let book = TodayBook(
        salon: "Studio", tz: TimeZone.current.identifier, date: "2026-12-17", now: now.timeIntervalSince1970 * 1000,
        appointments: [
            b(1, 9 * 60, 9 * 60 + 45, "Ruby S.", "Gloss & toner", "Sasha", "#2f7fd6"),
            b(2, 10 * 60, 11 * 60 + 30, "Mia T.", "Balayage", "Sasha", "#2f7fd6"),
            b(3, 11 * 60 + 45, 12 * 60 + 30, "Olivia R.", "Cut & blow-dry", "Jordan", "#9085e9"),
            b(4, 13 * 60, 13 * 60 + 30, "Grace L.", "Brow lamination", "Priya", "#e0805a"),
            b(5, 14 * 60, 15 * 60, "Ava K.", "Gel manicure", "Priya", "#e0805a"),
            b(6, 15 * 60 + 15, 16 * 60 + 15, "Chloe M.", "Root touch-up", "Jordan", "#9085e9"),
            b(7, 16 * 60 + 30, 17 * 60, "Zoe P.", "Fringe trim", "Sasha", "#2f7fd6"),
        ],
        total: 7,
        tomorrow: .init(date: "2026-12-18", count: 5, firstAt: at(24 * 60 + 9 * 60 + 30)))

    static let quiet = TodayBook(
        salon: "Studio", tz: TimeZone.current.identifier, date: "2026-12-17", now: now.timeIntervalSince1970 * 1000,
        appointments: [], total: 0,
        tomorrow: .init(date: "2026-12-18", count: 4, firstAt: at(24 * 60 + 9 * 60)))
}

/// A widget as the Home Screen shows it: its own background, Apple's
/// margins and corner radius (iPhone 15 Pro sizes).
private struct Tile<Content: View>: View {
    let width: CGFloat
    let height: CGFloat
    @ViewBuilder var content: Content

    var body: some View {
        content
            .padding(16)
            .frame(width: width, height: height, alignment: .topLeading)
            .background(KairoBackground())
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            .shadow(color: .black.opacity(0.18), radius: 10, y: 4)
    }
}

private struct HomeScreen: View {
    @Environment(\.colorScheme) private var scheme
    let book: TodayBook
    let now: Date

    var body: some View {
        VStack(spacing: 22) {
            HStack(spacing: 22) {
                Tile(width: 158, height: 158) { SmallToday(book: book, now: now) }
                Tile(width: 158, height: 158) { NoticeView(title: "Sign in to Kairo", detail: "Your day's bookings will show here.", symbol: "person.crop.circle") }
            }
            Tile(width: 338, height: 158) { MediumToday(book: book, now: now) }
            Tile(width: 338, height: 354) { LargeToday(book: book, now: now) }
        }
        .padding(28)
        .background(
            LinearGradient(colors: scheme == .dark
                           ? [Color(red: 0.10, green: 0.12, blue: 0.20), Color(red: 0.20, green: 0.14, blue: 0.24)]
                           : [Color(red: 0.62, green: 0.75, blue: 0.93), Color(red: 0.93, green: 0.78, blue: 0.80)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
        )
    }
}

private struct LockScreen: View {
    let book: TodayBook
    let now: Date

    var body: some View {
        VStack(spacing: 14) {
            InlineToday(book: book, now: now).font(.system(size: 15, weight: .semibold))
            Text("10:40").font(.system(size: 88, weight: .bold, design: .rounded))
            HStack(spacing: 14) {
                CircularToday(book: book, now: now).frame(width: 72, height: 72)
                RectangularToday(book: book, now: now).frame(width: 160, height: 72)
            }
        }
        .foregroundStyle(.white)
        .environment(\.colorScheme, .dark)
        .padding(28)
        .frame(width: 393)
        .background(LinearGradient(colors: [Color(red: 0.14, green: 0.20, blue: 0.36), Color(red: 0.05, green: 0.06, blue: 0.12)],
                                   startPoint: .top, endPoint: .bottom))
    }
}
