import SwiftUI
import WidgetKit

/// Kairo's widgets. One for now: today's book.
@main
struct KairoWidgetBundle: WidgetBundle {
    var body: some Widget {
        TodayWidget()
    }
}
