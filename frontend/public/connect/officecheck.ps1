# Xroga office check: measures a finished workbook, document or presentation, and changes nothing.
#   officecheck.ps1 report.xlsx        (.xlsx, .xlsm, .docx, .pptx)
# Needs no Office program. Every line that starts with CHECK is a measurement; what is wrong is for the person's request to say.
# officecheck.py is the same for Mac and Linux: change both together.
param([Parameter(Mandatory = $true, Position = 0)][string]$Path)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false } catch {}
Add-Type -ReferencedAssemblies System.Xml, System.Xml.Linq, System.Core, System.IO.Compression, System.IO.Compression.FileSystem -TypeDefinition @'
using System; using System.Collections.Generic; using System.Globalization; using System.IO; using System.IO.Compression; using System.Linq; using System.Text; using System.Text.RegularExpressions; using System.Xml; using System.Xml.Linq;
public class XrOffice {
  static readonly CultureInfo C = CultureInfo.InvariantCulture;
  static readonly XNamespace R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  int opened; readonly List<string> lines = new List<string>();
  ZipArchive zip; Dictionary<string, ZipArchiveEntry> parts = new Dictionary<string, ZipArchiveEntry>();

  void Say(string text, bool fault = false) { if (fault) opened++; lines.Add("CHECK " + text); }
  static IEnumerable<XElement> Every(XElement n, string name) { return n.DescendantsAndSelf().Where(x => x.Name.LocalName == name); }
  static XElement First(XElement n, params string[] names) { foreach (var name in names) n = n == null ? null : n.Elements().FirstOrDefault(x => x.Name.LocalName == name); return n; }
  static string A(XElement n, string name, string other = null) { var a = n == null ? null : n.Attributes().FirstOrDefault(x => x.Name.LocalName == name && x.Name.NamespaceName == ""); return a == null ? other : a.Value; }
  static string Any(XElement n, string name, string other = null) { var a = n == null ? null : n.Attributes().FirstOrDefault(x => x.Name.LocalName == name); return a == null ? other : a.Value; }
  static double D(string s, double other = 0) { double d; return double.TryParse(s, NumberStyles.Float, C, out d) ? d : other; }
  static string Text(XElement n) { return string.Concat(Every(n, "t").Select(t => t.Value)); }
  static string Some(IEnumerable<string> items, int most = 8) { var a = items.ToList(); return string.Join(", ", a.Take(most)) + (a.Count > most ? " and " + (a.Count - most) + " more" : ""); }

  XElement Xml(string name) {
    ZipArchiveEntry e; if (name == null || !parts.TryGetValue(name, out e)) return null;
    if (e.Length > 300000000) throw new InvalidDataException(name + " is too large to measure");
    // Office never writes a document type, and one could make the reader open other files or fill the memory.
    using (var s = e.Open()) using (var r = XmlReader.Create(s, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null })) return XElement.Load(r, LoadOptions.PreserveWhitespace);
  }
  static string Folder(string p) { int i = p.LastIndexOf('/'); return i < 0 ? "" : p.Substring(0, i); }
  static string Join(string folder, string to) {
    if (to.StartsWith("/")) return to.TrimStart('/');
    var at = new List<string>(folder == "" ? new string[0] : folder.Split('/'));
    foreach (var bit in to.Split('/')) { if (bit == "..") { if (at.Count > 0) at.RemoveAt(at.Count - 1); } else if (bit != "." && bit != "") at.Add(bit); }
    return string.Join("/", at);
  }
  /// What a part points to inside the file: id, kind, name.
  List<string[]> Links(string part) {
    var found = new List<string[]>(); if (part == null) return found;
    string folder = Folder(part), name = part.Substring(folder == "" ? 0 : folder.Length + 1);
    var tree = Xml((folder == "" ? "" : folder + "/") + "_rels/" + name + ".rels");
    if (tree != null) foreach (var r in tree.Elements()) if (A(r, "TargetMode") != "External") { var type = A(r, "Type", ""); found.Add(new[] { A(r, "Id"), type.Substring(type.LastIndexOf('/') + 1), Join(folder, A(r, "Target", "")) }); }
    return found;
  }
  static string[] By(List<string[]> links, string id) { return links.FirstOrDefault(l => l[0] == id) ?? new[] { "", "", "" }; }

  void Lost() {
    var kinds = new[] { "image", "chart", "worksheet", "slide", "media", "video", "audio" }; var bad = new List<string>();
    foreach (var name in parts.Keys.Where(k => k.EndsWith(".rels"))) {
      var folder = Folder(name); var up = Folder(folder); var file = name.Substring(folder.Length + 1);
      bad.AddRange(Links((up == "" ? "" : up + "/") + file.Substring(0, file.Length - 5)).Where(l => !parts.ContainsKey(l[2]) && kinds.Contains(l[1])).Select(l => l[2]));
    }
    if (bad.Count > 0) Say("MISSING inside the file: " + Some(bad.Distinct().OrderBy(x => x, StringComparer.Ordinal)), true);
  }

  static int Column(string s) { int n = 0; foreach (var c in s) n = n * 26 + c - 64; return n; }
  static string Letters(string at) { return Regex.Match(at, "^[A-Z]*").Value; }
  static string Digits(string at) { return Regex.Replace(at, "[A-Z]", ""); }

  /// How many characters a number takes in its number format, or 0 when that cannot be told.
  static int WidthOf(double value, string code) {
    code = Regex.Replace(code.Split(';')[0], "\"([^\"]*)\"|\\\\(.)|\\[[^\\]]*\\]|_.|\\*.", m => m.Groups[1].Success && m.Groups[1].Value != "" ? m.Groups[1].Value : m.Groups[2].Value);
    var I = RegexOptions.IgnoreCase;
    if (Regex.IsMatch(code, "[ymdhs]", I)) return Regex.IsMatch(code, "yy|d", I) && !Regex.IsMatch(code, "mmmm|dddd", I) ? Regex.Replace(code, "AM/PM", "AM", I).Length : 0;
    if (code.Contains("E") || code.Contains("?") || !Regex.IsMatch(code, "[0#]")) return 0;
    if (code.Contains("%")) value *= 100;
    var m2 = Regex.Match(code, "\\.(0+)"); int decimals = m2.Success ? m2.Groups[1].Length : 0;
    var text = Math.Abs(value).ToString((Regex.IsMatch(code, "#,|0,0") ? "N" : "F") + decimals, C);
    return text.Length + (value < 0 ? 1 : 0) + Regex.Replace(code, "[0#.,]", "").Length;
  }
  static readonly Dictionary<int, string> BuiltIn = new Dictionary<int, string> { {1,"0"},{2,"0.00"},{3,"#,##0"},{4,"#,##0.00"},{9,"0%"},{10,"0.00%"},{14,"mm/dd/yyyy"},{15,"d-mmm-yy"},{22,"m/d/yy h:mm"} };

  void Workbook() {
    XElement book = Xml("xl/workbook.xml"), shared = Xml("xl/sharedStrings.xml"), styles = Xml("xl/styles.xml"); var links = Links("xl/workbook.xml");
    var strings = shared == null ? new List<string>() : shared.Elements().Select(Text).ToList(); var formats = new List<string>();
    if (styles != null) {
      var own = new Dictionary<int, string>(); foreach (var n in Every(styles, "numFmt")) own[int.Parse(A(n, "numFmtId"), C)] = A(n, "formatCode", "");
      foreach (var x in Every(styles, "cellXfs").SelectMany(c => c.Elements())) { int i = int.Parse(A(x, "numFmtId", "0"), C); string f; formats.Add(own.TryGetValue(i, out f) || BuiltIn.TryGetValue(i, out f) ? f : ""); }
    }
    var filled = new Dictionary<string, List<int[]>>(); var charts = new List<string[]>(); int waiting = 0;
    foreach (var sheet in Every(book, "sheet")) {
      var name = A(sheet, "name"); var link = By(links, (string)sheet.Attribute(R + "id")); var tree = Xml(link[2]);
      if (tree == null || link[1] != "worksheet") continue;
      double usual = D(A(First(tree, "sheetFormatPr"), "defaultColWidth"), 8.43); var widths = new Dictionary<int, double>();
      foreach (var c in Every(tree, "col")) { int from = int.Parse(A(c, "min"), C), to = Math.Min(int.Parse(A(c, "max"), C), from + 500); var h = A(c, "hidden"); for (int i = from; i <= to; i++) widths[i] = h == "1" || h == "true" ? 0 : D(A(c, "width"), usual); }
      var merged = new HashSet<string>(Every(tree, "mergeCell").Select(m => A(m, "ref", "").Split(':')[0]));
      var have = new List<int[]>(); var wrong = new List<string>(); var texts = new List<string>(); var narrow = new SortedDictionary<string, int>(StringComparer.Ordinal); int formulas = 0;
      foreach (var cell in Every(tree, "c")) {
        string at = A(cell, "r", ""), kind = A(cell, "t"); XElement v = First(cell, "v"), f = First(cell, "f");
        var value = v != null ? v.Value : Text(cell); if (value == "") value = null;
        if (f != null) { formulas++; if (value == null) waiting++; }
        if (f != null && f.Value.Contains("#REF!")) wrong.Add(at + " #REF!"); else if (kind == "e") wrong.Add(at + " " + value);
        if (value == null && f == null) continue;
        have.Add(new[] { Column(Letters(at)), int.Parse(Digits(at), C) }); int n;
        if (kind == "s" && value != null && int.TryParse(value, NumberStyles.None, C, out n) && n < strings.Count) value = strings[n];
        if (kind == "s" || kind == "str" || kind == "inlineStr") { if (f == null && Regex.IsMatch(value ?? "", @"^\s*-?[0-9][0-9,]*(\.[0-9]+)?\s*\z")) texts.Add(at); }
        else if ((kind == null || kind == "n") && value != null && !merged.Contains(at)) {
          var letters = Letters(at); int style = int.Parse(A(cell, "s", "0"), C);
          int need = style < formats.Count && formats[style] != "" ? WidthOf(D(value), formats[style]) : 0; double room; if (!widths.TryGetValue(Column(letters), out room)) room = usual;
          if (room != 0 && need > room + 0.6) { int before; narrow.TryGetValue(letters, out before); narrow[letters] = Math.Max(before, need); }
        }
      }
      filled[name] = have;
      Say(have.Count > 0 ? "sheet \"" + name + "\": " + have.Select(a => a[1]).Distinct().Count() + " rows, " + have.Select(a => a[0]).Distinct().Count() + " columns with content, " + formulas + " formulas" : "sheet \"" + name + "\": empty");
      if (wrong.Count > 0) Say("ERROR VALUES in \"" + name + "\": " + Some(wrong), true);
      if (narrow.Count > 0) Say("TOO NARROW in \"" + name + "\": numbers or dates show as #### in column " + Some(narrow.Select(p => p.Key + " (needs " + p.Value + " characters)")), true);
      if (texts.Count > 0) Say("numbers stored as text in \"" + name + "\", so they are not added up (right for codes and phone numbers): " + Some(texts));
      foreach (var l in Links(link[2]).Where(l => l[1] == "drawing")) charts.AddRange(Links(l[2]).Where(x => x[1] == "chart").Select(x => new[] { name, x[2] }));
    }
    if (waiting > 0) Say(waiting + " formulas have no stored result yet: Excel works them out when it opens the file, a preview or another program shows them empty");
    foreach (var c in charts) ChartOf("chart in \"" + c[0] + "\"", c[1], filled);
  }

  void ChartOf(string where, string part, Dictionary<string, List<int[]>> filled) {
    var tree = Xml(part); if (tree == null) return;
    var series = Every(tree, "ser").ToList(); var title = string.Concat(Every(tree, "title").Take(1).Select(Text));
    if (series.Count == 0) { Say("EMPTY " + where + ": it has no data", true); return; }
    var bare = new List<string>();
    for (int i = 0; i < series.Count; i++) {
      var values = series[i].Elements().FirstOrDefault(n => n.Name.LocalName == "val" || n.Name.LocalName == "yVal");
      int points = values == null ? 0 : Every(values, "v").Count(); var ref1 = values == null ? "" : Every(values, "f").Select(n => n.Value).FirstOrDefault() ?? "";
      var m = Regex.Match(ref1, @"^'?(.+?)'?!\$?([A-Z]+)\$?([0-9]+)(?::\$?([A-Z]+)\$?([0-9]+))?\z");
      if (m.Success && filled != null) {
        var sheet = m.Groups[1].Value.Replace("''", "'"); int a = Column(m.Groups[2].Value), r1 = int.Parse(m.Groups[3].Value, C), b = m.Groups[4].Success ? Column(m.Groups[4].Value) : a, r2 = m.Groups[5].Success ? int.Parse(m.Groups[5].Value, C) : r1;
        if (!filled.ContainsKey(sheet) || !filled[sheet].Any(c => a <= c[0] && c[0] <= b && r1 <= c[1] && c[1] <= r2)) bare.Add("series " + (i + 1) + " (" + ref1 + ")");
      } else if (points == 0 && !m.Success) bare.Add("series " + (i + 1));
    }
    if (bare.Count > 0) Say("EMPTY " + where + ": no data in " + Some(bare), true);
    else Say(where + ": " + series.Count + " series" + (title != "" ? ", \"" + title + "\"" : ", no title"));
  }

  static readonly Regex Left = new Regex(@"lorem ipsum|\{\{[^}]*\}\}|\[(?:your|name|date|company|insert|address|title)\b[^\]]*\]|\bT(?:ODO|BD)\b|click to add", RegexOptions.IgnoreCase);
  void Leftovers(string text, string where = "") { var found = Left.Matches(text).Cast<Match>().Select(m => m.Value).Distinct().OrderBy(x => x, StringComparer.Ordinal).ToList(); if (found.Count > 0) Say("text that looks unfinished" + where + ": " + Some(found)); }

  void Document() {
    XElement tree = Xml("word/document.xml"), styles = Xml("word/styles.xml"); var named = new Dictionary<string, string>();
    if (styles != null) foreach (var s in Every(styles, "style")) named[Any(s, "styleId", "")] = Any(First(s, "name"), "val", "");
    var words = new List<string>(); int heads = 0;
    foreach (var p in Every(tree, "p")) {
      var text = Text(p).Trim(); var style = Every(p, "pStyle").Select(s => Any(s, "val", "")).FirstOrDefault() ?? "";
      words.AddRange(Regex.Split(text, @"\s+").Where(w => w != "")); string full; if (!named.TryGetValue(style, out full)) full = style;
      if (text != "" && Regex.IsMatch(full, "^(heading|title)", RegexOptions.IgnoreCase)) heads++;
    }
    int pictures = Every(tree, "blip").Count();
    Say("document: " + words.Count + " words, " + heads + " headings, " + Every(tree, "tbl").Count() + " tables, " + pictures + " pictures");
    if (words.Count > 400 && heads == 0) Say("no heading styles, so there is no outline and no table of contents");
    if (words.Count == 0 && pictures == 0) Say("EMPTY document", true);
    var size = Every(tree, "pgSz").FirstOrDefault(); var margin = Every(tree, "pgMar").FirstOrDefault();
    if (size != null) {
      double room = (D(Any(size, "w"), 12240) - D(Any(margin, "left"), 1440) - D(Any(margin, "right"), 1440)) * 635;
      int over = Every(tree, "inline").Count(n => First(n, "extent") != null && D(A(First(n, "extent"), "cx")) > room * 1.02);
      if (over > 0) Say("TOO WIDE: " + over + " pictures are wider than the text area of the page", true);
    }
    Leftovers(string.Join(" ", words));
  }

  static double[] Spot(XElement shape) { var x = shape.DescendantsAndSelf().FirstOrDefault(n => n.Name.LocalName == "xfrm" && First(n, "ext") != null); return x == null ? null : new[] { D(A(First(x, "off"), "x")), D(A(First(x, "off"), "y")), D(A(First(x, "ext"), "cx")), D(A(First(x, "ext"), "cy")) }; }
  static string[] Holder(XElement shape) { var ph = Every(shape, "ph").FirstOrDefault(); return ph == null ? null : new[] { A(ph, "type", "body").Replace("ctrTitle", "title"), A(ph, "idx", "0") }; }
  static double Size(XElement n) { return Every(n, "defRPr").Where(r => A(r, "sz") != null).Select(r => D(A(r, "sz")) / 100).FirstOrDefault(); }
  static string F(double d, string how) { return Math.Round(d, how.Length - 2, MidpointRounding.ToEven).ToString(how, C); }

  void Slides() {
    var show = Xml("ppt/presentation.xml"); var links = Links("ppt/presentation.xml"); var page = Every(show, "sldSz").First(); double W = D(A(page, "cx")), H = D(A(page, "cy"));
    var order = Every(show, "sldId").Select(s => By(links, (string)s.Attribute(R + "id"))[2]).Where(p => p != "").ToList();
    Say("presentation: " + order.Count + " slides, " + F(W / 914400, "0.00") + " x " + F(H / 914400, "0.00") + " inches");
    for (int number = 1; number <= order.Count; number++) {
      var part = order[number - 1]; var tree = Xml(part); var here = Links(part);
      var layout = here.Where(l => l[1] == "slideLayout").Select(l => l[2]).FirstOrDefault(); var master = Links(layout).Where(l => l[1] == "slideMaster").Select(l => l[2]).FirstOrDefault();
      var above = new[] { layout, master }.Where(p => p != null).Select(Xml).Where(x => x != null).ToList();
      Func<string, double> based = k => { var s = above.Count == 0 ? 0 : Every(above.Last(), k).Select(Size).FirstOrDefault(d => d > 0); return s > 0 ? s : 18; };
      var boxes = new List<KeyValuePair<string, double[]>>(); var pics = new List<KeyValuePair<string, double[]>>(); var texts = new List<string>(); var outside = new List<string>(); var full = new List<string>();
      var content = First(tree, "cSld", "spTree"); var shapes = content == null ? new List<XElement>() : content.Elements().ToList();
      foreach (var shape in shapes) {
        var tag = shape.Name.LocalName; if (tag != "sp" && tag != "pic" && tag != "graphicFrame" && tag != "cxnSp") continue;
        var name = Every(shape, "cNvPr").Select(n => A(n, "name", "")).FirstOrDefault(); if (string.IsNullOrEmpty(name)) name = tag;
        var at = Spot(shape); var ph = Holder(shape); double sizeHere = 0;
        if (ph != null) {
          var like = above.SelectMany(a => Every(a, "sp")).Where(s => { var q = Holder(s); return q != null && (q[0] == ph[0] || (q[1] == ph[1] && ph[1] != "0")); }).ToList();
          at = at ?? like.Select(Spot).FirstOrDefault(s => s != null); sizeHere = like.Select(Size).FirstOrDefault(d => d > 0); if (sizeHere == 0) sizeHere = based(ph[0] == "title" ? "titleStyle" : "bodyStyle");
        }
        var body = First(shape, "txBody"); var text = body == null ? "" : string.Join("\n", Every(body, "p").Select(Text));
        if (ph != null && tag == "sp" && text.Trim() == "" && ph[0] != "dt" && ph[0] != "ftr" && ph[0] != "sldNum") Say("slide " + number + ": the placeholder \"" + name + "\" is empty");
        if (at == null) continue;
        double x = at[0], y = at[1], w = at[2], h = at[3];
        // a picture that fills the slide is a background, and words on it are meant
        if (tag == "pic" && w * h < 0.6 * W * H) pics.Add(new KeyValuePair<string, double[]>(name, new[] { x, y, w, h }));
        if (tag != "cxnSp" && (tag != "sp" || text.Trim() != "")) {
          if (x + w <= 0 || y + h <= 0 || x >= W || y >= H) outside.Add(name + " (not on the slide at all)");
          else if (Math.Min(x, y) < -W * 0.01 || x + w > W * 1.01 || y + h > H * 1.01) outside.Add(name + " (" + F(Math.Max(Math.Max(-x, -y), Math.Max(x + w - W, y + h - H)) / 914400, "0.00") + " inches over the edge)");
        }
        if (text.Trim() == "") continue;
        texts.Add(text); var props = First(body, "bodyPr"); double top = D(A(props, "tIns"), 45720) + D(A(props, "bIns"), 45720), room = w - D(A(props, "lIns"), 91440) - D(A(props, "rIns"), 91440), need = 0;
        bool wrap = A(props, "wrap") != "none"; var fit = First(props, "normAutofit"); double scale = fit == null ? 1 : D(A(fit, "fontScale"), 100000) / 100000;
        foreach (var p in Every(body, "p")) {
          double pt = Every(p, "rPr").Where(r => A(r, "sz") != null).Select(r => D(A(r, "sz")) / 100).DefaultIfEmpty(sizeHere > 0 ? sizeHere : 18).Max() * scale;
          // letters are about half as wide as high; wide scripts are as wide as high
          double wide = 0; var line = Text(p); for (int i = 0; i < line.Length; i++) { wide += line[i] > 0x2E80 ? 1.0 : 0.5; if (char.IsHighSurrogate(line[i])) i++; }
          need += Math.Max(1, wrap && room > 0 ? Math.Ceiling(wide * pt * 12700 / room) : 1) * pt * 1.2 * 12700;
        }
        bool turned = Every(shape, "xfrm").Any(n => !string.IsNullOrEmpty(A(n, "rot"))) || A(props, "vert", "horz") != "horz";
        if (First(props, "spAutoFit") != null) { h = Math.Max(h, need + top); if (y + h > H * 1.02 && !turned) full.Add(name + " (grows past the bottom edge)"); }
        else if (!turned && need > (h - top) * 1.25) full.Add(name + " (needs about " + F(need / Math.Max(1, h - top), "0.0") + " times its height)");
        if (!turned) boxes.Add(new KeyValuePair<string, double[]>(name, new[] { x, y, w, Math.Min(h, need + top) }));
      }
      foreach (var l in here.Where(l => l[1] == "chart")) ChartOf("chart on slide " + number, l[2], null);
      if (outside.Count > 0) Say("OUTSIDE slide " + number + ": " + Some(outside), true);
      if (full.Count > 0) Say("TEXT DOES NOT FIT on slide " + number + ": " + Some(full), true);
      var clash = new List<string>();
      for (int i = 0; i < boxes.Count; i++) for (int j = i + 1; j < boxes.Count; j++) {
        double[] a = boxes[i].Value, b = boxes[j].Value; double wide = Math.Min(a[0] + a[2], b[0] + b[2]) - Math.Max(a[0], b[0]), high = Math.Min(a[1] + a[3], b[1] + b[3]) - Math.Max(a[1], b[1]);
        if (wide > 0 && high > 0 && wide * high > 0.25 * Math.Min(a[2] * a[3], b[2] * b[3])) clash.Add(boxes[i].Key + " and " + boxes[j].Key);
      }
      var lies = boxes.SelectMany(a => pics.Where(b => Math.Min(a.Value[0] + a.Value[2], b.Value[0] + b.Value[2]) - Math.Max(a.Value[0], b.Value[0]) > 0.02 * W && Math.Min(a.Value[1] + a.Value[3], b.Value[1] + b.Value[3]) - Math.Max(a.Value[1], b.Value[1]) > 0.02 * H).Select(b => a.Key + " on " + b.Key)).ToList();
      if (lies.Count > 0) Say("words lie on a picture on slide " + number + ", look whether that is meant and can be read: " + Some(lies));
      if (clash.Count > 0) Say("TEXT OVER TEXT on slide " + number + ": " + Some(clash), true);
      if (content != null && texts.Count == 0 && !shapes.Any(n => n.Name.LocalName == "pic" || n.Name.LocalName == "graphicFrame" || n.Name.LocalName == "grpSp")) Say("EMPTY slide " + number, true);
      Leftovers(string.Join("\n", texts), " on slide " + number);
    }
  }

  public static string[] Measure(string path) {
    var o = new XrOffice();
    try {
      using (var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) using (o.zip = new ZipArchive(file, ZipArchiveMode.Read)) {
        foreach (var e in o.zip.Entries) o.parts[e.FullName] = e;
        o.Lost();
        if (o.parts.ContainsKey("xl/workbook.xml")) o.Workbook(); else if (o.parts.ContainsKey("word/document.xml")) o.Document(); else if (o.parts.ContainsKey("ppt/presentation.xml")) o.Slides();
        else o.Say("cannot be opened: this is not an Office file", true);
      }
    } catch (Exception problem) { o.Say("cannot be opened: " + problem.GetType().Name + ": " + problem.Message, true); }
    o.lines.Add("CHECK RESULT " + Path.GetFileName(path) + ": " + (o.opened > 0 ? o.opened + " open" : "nothing open"));
    return o.lines.ToArray();
  }
}
'@
[XrOffice]::Measure($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Path))
