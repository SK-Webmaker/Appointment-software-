import SwiftUI
import WidgetKit

// "Today" — the day's book on the Home Screen and the Lock Screen.
//
// Built the way Apple's own Calendar widget is read: the weekday in the accent
// colour, the date large, then what is next. Kairo's blue takes Calendar's red,
// and each booking carries its team member's colour, as on the calendar in the
// app. Tapping it opens the app on today.

// MARK: - Timeline

struct TodayEntry: TimelineEntry {
    enum State {
        case book(TodayBook)
        case signedOut
        case unreachable
    }

    let date: Date
    let state: State
}

struct TodayProvider: TimelineProvider {
    func placeholder(in context: Context) -> TodayEntry {
        TodayEntry(date: .now, state: .book(.sample))
    }

    func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
        // The widget gallery shows a sample: a real book belongs on the phone,
        // not in a picker somebody might be looking over your shoulder at.
        if context.isPreview {
            completion(placeholder(in: context))
            return
        }
        Task { completion(TodayEntry(date: .now, state: await Self.current())) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
        Task {
            let state = await Self.current()
            let now = Date.now
            var dates = [now]
            if case .book(let book) = state {
                // A new look at every start and every finish, so "next" moves
                // on by itself between fetches.
                dates += book.changes.filter { $0 > now }.sorted().prefix(30)
            }
            let entries = dates.map { TodayEntry(date: $0, state: state) }
            // Half-hourly is well inside what iOS allows a widget in a day, and
            // a booking made online shows up within the half hour.
            let refresh = now.addingTimeInterval(state.isSignedOut ? 3 * 3600 : 30 * 60)
            completion(Timeline(entries: entries, policy: .after(refresh)))
        }
    }

    /// The book, or the last one we saw today when the salon cannot be reached.
    private static func current() async -> TodayEntry.State {
        switch await TodayFetch.load() {
        case .book(let book):
            if let data = try? JSONEncoder().encode(book) { UserDefaults.standard.set(data, forKey: cacheKey) }
            return .book(book)
        case .signedOut:
            UserDefaults.standard.removeObject(forKey: cacheKey)
            return .signedOut
        case .unreachable:
            if let data = UserDefaults.standard.data(forKey: cacheKey),
               let book = try? JSONDecoder().decode(TodayBook.self, from: data),
               book.date == todayString(in: book.zone) {
                return .book(book)
            }
            return .unreachable
        }
    }

    private static let cacheKey = "kairo.today"

    private static func todayString(in zone: TimeZone) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let c = calendar.dateComponents([.year, .month, .day], from: .now)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
}

private extension TodayEntry.State {
    var isSignedOut: Bool { if case .signedOut = self { return true } else { return false } }
}

// MARK: - Widget

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "KairoToday", provider: TodayProvider()) { entry in
            TodayWidgetView(entry: entry)
                .containerBackground(for: .widget) { KairoBackground() }
        }
        .configurationDisplayName("Today")
        .description("Who's next, and the rest of your day at a glance.")
        .supportedFamilies([
            .systemSmall, .systemMedium, .systemLarge,
            .accessoryRectangular, .accessoryInline, .accessoryCircular,
        ])
    }
}

struct TodayWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: TodayEntry

    var body: some View {
        Group {
            switch entry.state {
            case .book(let book):
                switch family {
                case .systemSmall: SmallToday(book: book, now: entry.date)
                case .systemMedium: MediumToday(book: book, now: entry.date)
                case .systemLarge: LargeToday(book: book, now: entry.date)
                case .accessoryRectangular: RectangularToday(book: book, now: entry.date)
                case .accessoryInline: InlineToday(book: book, now: entry.date)
                case .accessoryCircular: CircularToday(book: book, now: entry.date)
                default: SmallToday(book: book, now: entry.date)
                }
            case .signedOut:
                NoticeView(title: "Sign in to Kairo", detail: "Your day's bookings will show here.", symbol: "person.crop.circle")
            case .unreachable:
                NoticeView(title: "Can't reach Kairo", detail: "It will try again shortly.", symbol: "wifi.slash")
            }
        }
        .widgetURL(Self.link(for: entry))
    }

    static func link(for entry: TodayEntry) -> URL {
        if case .book(let book) = entry.state {
            return URL(string: "kairo://calendar?date=\(book.date)")!
        }
        return URL(string: "kairo://open")!
    }
}

// MARK: - Home Screen

/// Weekday in Kairo blue, the date large: how Calendar says "today".
struct DayHeader: View {
    let book: TodayBook
    let now: Date
    var size: CGFloat = 30

    var body: some View {
        VStack(alignment: .leading, spacing: -1) {
            Text(now.formatted(Date.FormatStyle(timeZone: book.zone).weekday(.wide)).uppercased())
                .font(.system(size: 11, weight: .semibold))
                .tracking(0.4)
                .foregroundStyle(Color.kairoAccent)
                .widgetAccentable()
            Text(now.formatted(Date.FormatStyle(timeZone: book.zone).day()))
                .font(.system(size: size, weight: .regular))
                .foregroundStyle(.primary)
        }
        .lineLimit(1)
    }
}

struct SmallToday: View {
    let book: TodayBook
    let now: Date

    var body: some View {
        let ahead = book.ahead(of: now)
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
                DayHeader(book: book, now: now)
                Spacer(minLength: 0)
                KairoBadge(size: 20)
            }
            Spacer(minLength: 4)
            if let first = ahead.first {
                let inChair = first.start <= now
                Text(inChair ? "NOW" : "NEXT · \(book.time(first.start))")
                    .font(.system(size: 10, weight: .bold))
                    .tracking(0.3)
                    .foregroundStyle(inChair ? Color.kairoLive : .secondary)
                    .padding(.bottom, 3)
                BookingCard(booking: first, book: book, compact: true)
                Text(ahead.count > 1 ? "\(ahead.count - 1) more today" : "Last one today")
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(.secondary)
                    .padding(.top, 5)
            } else {
                DayDone(book: book)
            }
        }
    }
}

struct MediumToday: View {
    let book: TodayBook
    let now: Date

    var body: some View {
        let ahead = book.ahead(of: now)
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 0) {
                DayHeader(book: book, now: now, size: 34)
                Spacer(minLength: 0)
                if book.total > 0 {
                    Text(summary(ahead: ahead.count))
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.bottom, 8)
                }
                KairoBadge(size: 18)
            }
            .frame(width: 92, alignment: .leading)

            VStack(alignment: .leading, spacing: 6) {
                if ahead.isEmpty {
                    Spacer(minLength: 0)
                    DayDone(book: book, icon: true)
                    Spacer(minLength: 0)
                } else {
                    ForEach(ahead.prefix(3)) { b in
                        BookingRow(booking: b, book: book, live: b.start <= now)
                    }
                    Spacer(minLength: 0)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func summary(ahead: Int) -> String {
        if ahead == 0 { return "\(book.total) booked, all done" }
        return ahead == book.total ? "\(book.total) booked" : "\(ahead) of \(book.total) to go"
    }
}

struct LargeToday: View {
    let book: TodayBook
    let now: Date

    var body: some View {
        let ahead = book.ahead(of: now)
        let shown = Array(ahead.prefix(5))
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
                DayHeader(book: book, now: now, size: 34)
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 6) {
                    KairoBadge(size: 22)
                    if book.total > 0 {
                        Text("\(book.done(by: now)) done · \(ahead.count) to go")
                            .font(.system(size: 12, weight: .medium))
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .padding(.bottom, 10)

            if shown.isEmpty {
                Spacer(minLength: 0)
                DayDone(book: book, icon: true)
                Spacer(minLength: 0)
            } else {
                VStack(spacing: 6) {
                    ForEach(shown) { b in
                        BookingRow(booking: b, book: book, live: b.start <= now, showStaff: true)
                    }
                }
                Spacer(minLength: 0)
                footer(more: ahead.count - shown.count)
            }
        }
    }

    @ViewBuilder
    private func footer(more: Int) -> some View {
        if more > 0 {
            Text("\(more) more today")
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(.secondary)
        } else if let first = book.tomorrow.first, book.tomorrow.count > 0 {
            Text("Tomorrow: \(book.tomorrow.count) booked, first at \(book.time(first))")
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(.secondary)
        }
    }
}

/// The next client, as a block of their team member's colour.
struct BookingCard: View {
    let booking: TodayBook.Booking
    let book: TodayBook
    var compact = false

    var body: some View {
        HStack(spacing: 7) {
            Capsule().fill(booking.tint).frame(width: 3.5)
            VStack(alignment: .leading, spacing: 1) {
                Text(booking.client)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(.primary)
                    .privacySensitive()
                Text(booking.service.isEmpty ? "\(book.time(booking.start)) – \(book.time(booking.end))" : booking.service)
                    .font(.system(size: 12))
                    .foregroundStyle(.secondary)
            }
            .lineLimit(1)
            Spacer(minLength: 0)
        }
        .padding(.vertical, 6)
        .padding(.leading, 6)
        .padding(.trailing, 4)
        .background(booking.tint.opacity(0.14), in: RoundedRectangle(cornerRadius: 9, style: .continuous))
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// One line of the day: time, then who and what, on a tint of their colour.
struct BookingRow: View {
    let booking: TodayBook.Booking
    let book: TodayBook
    var live = false
    var showStaff = false

    var body: some View {
        HStack(spacing: 8) {
            Capsule().fill(booking.tint).frame(width: 3.5)
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 5) {
                    Text(booking.client)
                        .font(.system(size: 13, weight: .semibold))
                        .privacySensitive()
                    if live {
                        Text("NOW")
                            .font(.system(size: 9, weight: .bold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 4)
                            .padding(.vertical, 1.5)
                            .background(Color.kairoLive, in: Capsule())
                    }
                }
                Text(detail)
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
            }
            .lineLimit(1)
            Spacer(minLength: 4)
            Text(book.time(booking.start))
                .font(.system(size: 12, weight: .medium).monospacedDigit())
                .foregroundStyle(.secondary)
        }
        .padding(.vertical, 5)
        .padding(.leading, 5)
        .padding(.trailing, 8)
        .background(booking.tint.opacity(0.13), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
    }

    private var detail: String {
        let parts = [booking.service, showStaff ? booking.staff : ""].filter { !$0.isEmpty }
        return parts.isEmpty ? "\(book.time(booking.start)) – \(book.time(booking.end))" : parts.joined(separator: " · ")
    }
}

/// Nothing left today: say so, and what tomorrow looks like.
struct DayDone: View {
    let book: TodayBook
    var icon = false

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            if icon {
                Image(systemName: book.total == 0 ? "calendar" : "checkmark.circle.fill")
                    .font(.system(size: 22, weight: .regular))
                    .foregroundStyle(Color.kairoAccent)
                    .widgetAccentable()
                    .padding(.bottom, 4)
            }
            Text(book.total == 0 ? "No bookings today" : "That's everyone")
                .font(.system(size: 14, weight: .semibold))
            if let first = book.tomorrow.first, book.tomorrow.count > 0 {
                Text("Tomorrow: \(book.tomorrow.count) booked, first at \(book.time(first))")
                    .font(.system(size: 12))
                    .foregroundStyle(.secondary)
            } else {
                Text("Nothing booked tomorrow yet")
                    .font(.system(size: 12))
                    .foregroundStyle(.secondary)
            }
        }
        .lineLimit(2)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct NoticeView: View {
    @Environment(\.widgetFamily) private var family
    let title: String
    let detail: String
    let symbol: String

    var body: some View {
        switch family {
        case .accessoryInline:
            Label(title, systemImage: symbol)
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: symbol).font(.system(size: 18, weight: .semibold))
            }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text("Kairo").font(.headline)
                Text(title).font(.caption)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        default:
            VStack(alignment: .leading, spacing: 4) {
                KairoBadge(size: 26)
                Spacer(minLength: 0)
                Text(title).font(.system(size: 15, weight: .semibold))
                Text(detail).font(.system(size: 12)).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }
}

// MARK: - Lock Screen

struct RectangularToday: View {
    let book: TodayBook
    let now: Date

    var body: some View {
        let ahead = book.ahead(of: now)
        VStack(alignment: .leading, spacing: 0) {
            if let first = ahead.first {
                Text(first.start <= now ? "Now · until \(book.time(first.end))" : book.time(first.start))
                    .font(.headline)
                    .widgetAccentable()
                Text(first.client).font(.body).privacySensitive()
                Text(first.service.isEmpty ? "\(ahead.count - 1) more today" : first.service)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            } else {
                Text(book.total == 0 ? "No bookings" : "All done today")
                    .font(.headline)
                    .widgetAccentable()
                if let first = book.tomorrow.first, book.tomorrow.count > 0 {
                    Text("Tomorrow \(book.time(first))").font(.body)
                    Text("\(book.tomorrow.count) booked").font(.caption).foregroundStyle(.secondary)
                }
            }
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct InlineToday: View {
    let book: TodayBook
    let now: Date

    var body: some View {
        if let first = book.ahead(of: now).first {
            Label(first.start <= now ? "Now · \(first.client)" : "\(book.time(first.start)) · \(first.client)",
                  systemImage: "calendar")
        } else {
            Label(book.total == 0 ? "No bookings today" : "All done today", systemImage: "calendar")
        }
    }
}

struct CircularToday: View {
    let book: TodayBook
    let now: Date

    var body: some View {
        let left = book.ahead(of: now).count
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: -2) {
                Text("\(left)")
                    .font(.system(size: 22, weight: .semibold, design: .rounded))
                    .widgetAccentable()
                Text("to go").font(.system(size: 10, weight: .medium))
            }
        }
    }
}

// MARK: - Kairo look

extension Color {
    /// Kairo blue: the app's accent, a little brighter on dark so it reads.
    static let kairoAccent = Color(UIColor { $0.userInterfaceStyle == .dark
        ? UIColor(red: 0.30, green: 0.61, blue: 0.95, alpha: 1)      // #4C9BF2
        : UIColor(red: 0.18, green: 0.50, blue: 0.84, alpha: 1) })   // #2F7FD6
    /// The appointment happening right now.
    static let kairoLive = Color(UIColor { $0.userInterfaceStyle == .dark
        ? UIColor(red: 0.20, green: 0.83, blue: 0.60, alpha: 1)      // #34D399
        : UIColor(red: 0.06, green: 0.62, blue: 0.42, alpha: 1) })   // #109E6B

    init?(hex: String) {
        let h = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
        guard h.count == 6, let v = UInt32(h, radix: 16) else { return nil }
        self.init(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
    }
}

extension TodayBook.Booking {
    var tint: Color { Color(hex: color) ?? .kairoAccent }
}

/// Kairo's night navy in dark mode, as in the app; plain white in light mode,
/// as Apple's own widgets are.
struct KairoBackground: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        if scheme == .dark {
            LinearGradient(colors: [Color(red: 0.067, green: 0.102, blue: 0.157),     // #111A28
                                    Color(red: 0.027, green: 0.039, blue: 0.063)],    // #070A10
                           startPoint: .top, endPoint: .bottom)
        } else {
            Color.white
        }
    }
}

/// The app icon in miniature: the K on Kairo's blue.
struct KairoBadge: View {
    var size: CGFloat

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.2237, style: .continuous)
                .fill(LinearGradient(colors: [Color(red: 0.22, green: 0.73, blue: 0.97),    // #38BAF8
                                              Color(red: 0.12, green: 0.33, blue: 0.85)],   // #1F55D9
                                     startPoint: .topLeading, endPoint: .bottomTrailing))
            KairoMark()
                .padding(size * 0.2)
        }
        .frame(width: size, height: size)
        .widgetAccentable()
        .accessibilityHidden(true)
    }
}

/// The K, drawn from the app icon's own geometry.
struct KairoMark: View {
    var body: some View {
        ZStack {
            KairoK().fill(Color.white)
            KairoDot().fill(Color(red: 0.73, green: 0.90, blue: 0.99))
        }
    }
}

/// The icon's K sits in x 285…771, y 213…794 of its 1024 square. This maps
/// that box, centred, onto whatever space the mark is given.
private func iconSpace(_ rect: CGRect) -> (scale: CGFloat, point: (CGFloat, CGFloat) -> CGPoint) {
    let s = min(rect.width, rect.height) / 590
    let ox = rect.minX + (rect.width - 486 * s) / 2 - 285 * s
    let oy = rect.minY + (rect.height - 581 * s) / 2 - 213 * s
    return (s, { x, y in CGPoint(x: ox + x * s, y: oy + y * s) })
}

private struct KairoK: Shape {
    func path(in rect: CGRect) -> Path {
        let (s, p) = iconSpace(rect)
        var k = Path()
        k.move(to: p(333, 277)); k.addLine(to: p(333, 746))
        k.move(to: p(352, 488)); k.addQuadCurve(to: p(612, 340), control: p(440, 360))
        k.move(to: p(418, 566)); k.addLine(to: p(676, 746))
        return k.strokedPath(StrokeStyle(lineWidth: 96 * s, lineCap: .round, lineJoin: .round))
    }
}

private struct KairoDot: Shape {
    func path(in rect: CGRect) -> Path {
        let (s, p) = iconSpace(rect)
        let c = p(703, 281), r = 68 * s
        return Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r))
    }
}

// MARK: - Sample

extension TodayBook {
    /// What the widget gallery shows. Nobody real.
    static var sample: TodayBook {
        let start = Calendar.current.startOfDay(for: .now)
        func at(_ min: Int) -> Double { start.addingTimeInterval(Double(min) * 60).timeIntervalSince1970 * 1000 }
        func b(_ id: Int, _ s: Int, _ e: Int, _ c: String, _ sv: String, _ st: String, _ col: String) -> Booking {
            Booking(id: id, startMin: s, endMin: e, startsAt: at(s), endsAt: at(e), client: c, service: sv,
                    staff: st, color: col, status: "booked")
        }
        let nowMin = Calendar.current.component(.hour, from: .now) * 60
        let base = min(max(nowMin, 9 * 60), 15 * 60)
        let list = [
            b(1, base + 30, base + 90, "Mia T.", "Balayage", "Sasha", "#2f7fd6"),
            b(2, base + 90, base + 135, "Olivia R.", "Cut & blow-dry", "Jordan", "#9085e9"),
            b(3, base + 150, base + 180, "Grace L.", "Brow lamination", "Sasha", "#2f7fd6"),
            b(4, base + 195, base + 255, "Ava K.", "Gel manicure", "Priya", "#e0805a"),
            b(5, base + 270, base + 330, "Chloe M.", "Root touch-up", "Jordan", "#9085e9"),
        ]
        return TodayBook(salon: "Your salon", tz: TimeZone.current.identifier, date: "",
                         now: Date.now.timeIntervalSince1970 * 1000, appointments: list, total: list.count,
                         tomorrow: Tomorrow(date: "", count: 6, firstAt: at(24 * 60 + 9 * 60)))
    }
}
