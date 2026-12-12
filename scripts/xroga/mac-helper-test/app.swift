import Cocoa
func note(_ t: String) { let u = URL(fileURLWithPath: "/tmp/app.log"); let old = (try? String(contentsOf: u, encoding: .utf8)) ?? ""; try? (old + t + "\n").write(to: u, atomically: true, encoding: .utf8) }
class D: NSObject, NSApplicationDelegate, NSTableViewDataSource, NSTableViewDelegate, NSTextFieldDelegate {
  var w: NSWindow!; var rows = [["Apple","5"],["Mango","9"]]
  func applicationDidFinishLaunching(_ n: Notification) {
    let bar = NSMenu(); let appItem = NSMenuItem(); bar.addItem(appItem); appItem.submenu = NSMenu()
    let fileItem = NSMenuItem(); bar.addItem(fileItem); let file = NSMenu(title: "File"); fileItem.submenu = file
    file.addItem(withTitle: "Export as...", action: #selector(export), keyEquivalent: "").target = self; NSApp.mainMenu = bar
    w = NSWindow(contentRect: NSRect(x: 100, y: 100, width: 420, height: 420), styleMask: [.titled, .closable], backing: .buffered, defer: false); w.title = "Xroga ax test"
    let v = w.contentView!
    let b = NSButton(title: "Save report", target: self, action: #selector(save)); b.frame = NSRect(x: 20, y: 370, width: 160, height: 30); v.addSubview(b)
    let c = NSButton(checkboxWithTitle: "Dark mode", target: self, action: #selector(dark(_:))); c.frame = NSRect(x: 20, y: 330, width: 160, height: 24); v.addSubview(c)
    let l = NSTextField(labelWithString: "Your name"); l.frame = NSRect(x: 20, y: 300, width: 160, height: 20); v.addSubview(l)
    let e = NSTextField(frame: NSRect(x: 20, y: 270, width: 220, height: 24)); e.delegate = self; v.addSubview(e)
    let t = NSTableView(); for (i, n) in ["Item","Count"].enumerated() { let col = NSTableColumn(identifier: NSUserInterfaceItemIdentifier("\(i)")); col.title = n; col.width = 150; t.addTableColumn(col) }
    t.dataSource = self; t.delegate = self
    let s = NSScrollView(frame: NSRect(x: 20, y: 20, width: 360, height: 220)); s.documentView = t; v.addSubview(s)
    w.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
    Timer.scheduledTimer(withTimeInterval: 500, repeats: false) { _ in NSApp.terminate(nil) }
  }
  @objc func save() { note("saved") }
  @objc func export() { note("export") }
  @objc func dark(_ s: NSButton) { note("dark=\(s.state == .on)") }
  func controlTextDidChange(_ n: Notification) { note("name=" + (n.object as! NSTextField).stringValue) }
  func numberOfRows(in t: NSTableView) -> Int { rows.count }
  func tableView(_ t: NSTableView, viewFor c: NSTableColumn?, row: Int) -> NSView? { let f = NSTextField(string: rows[row][Int(c!.identifier.rawValue)!]); f.isEditable = true; f.isBordered = false; return f }
}
let app = NSApplication.shared; app.setActivationPolicy(.regular); let d = D(); app.delegate = d; app.run()
