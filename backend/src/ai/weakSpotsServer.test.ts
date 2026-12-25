import assert from 'node:assert/strict';
import test from 'node:test';
import { newPastedSql, newWeakSpots } from './weakSpots.js';

/** What each rule must see, and the same thing written safely, which it must leave alone. */
const CASES: Array<[string, string, RegExp, string[], string[]]> = [
  ['Go', 'main.go', /./, [
    'func h(w http.ResponseWriter, r *http.Request) {\n\thost := r.URL.Query().Get("host")\n\texec.Command("sh", "-c", "ping "+host).Run()\n}|command',
    'func h(w http.ResponseWriter, r *http.Request) {\n\tq := fmt.Sprintf("SELECT * FROM users WHERE name = \'%s\'", r.FormValue("name"))\n\trows, err := db.Query(q)\n}|SQL',
    'func h(w http.ResponseWriter, r *http.Request) {\n\tname := r.PathValue("name")\n\tdb.QueryRowContext(r.Context(), "SELECT * FROM t WHERE n = \'"+name+"\'")\n}|SQL',
    'func h(w http.ResponseWriter, r *http.Request) {\n\tb, err := os.ReadFile("files/" + r.URL.Query().Get("f"))\n}|opens a file',
    'func h(w http.ResponseWriter, r *http.Request) {\n\tresp, err := http.Get(r.FormValue("url"))\n}|fetches an address',
    'func h(w http.ResponseWriter, r *http.Request) {\n\thttp.Redirect(w, r, r.FormValue("next"), 302)\n}|sends people',
    'var c = &tls.Config{InsecureSkipVerify: true}|does not check who',
  ], [
    'func h(w http.ResponseWriter, r *http.Request) {\n\trows, err := db.Query("SELECT * FROM users WHERE name = $1", r.FormValue("name"))\n}',
    'func h(w http.ResponseWriter, r *http.Request) {\n\tid, err := strconv.Atoi(r.FormValue("id"))\n\tdb.Query(fmt.Sprintf("SELECT * FROM t WHERE id = %d", id))\n}',
    'func h(w http.ResponseWriter, r *http.Request) {\n\tf := filepath.Base(r.FormValue("f"))\n\tos.ReadFile("files/" + f)\n}',
    'func h(w http.ResponseWriter, r *http.Request) {\n\tcity := r.FormValue("city")\n\thttp.Get("https://api.example.com/w?q=" + url.QueryEscape(city))\n}',
    'func h(w http.ResponseWriter, r *http.Request) {\n\tcol := r.FormValue("sort")\n\tif !allowedColumns[col] { return }\n\tdb.Query("SELECT * FROM t ORDER BY " + col)\n}',
    'func h(w http.ResponseWriter, r *http.Request) {\n\texec.Command("convert", r.FormValue("size"), "a.png").Run()\n}',
  ]],
  ['Java', 'src/A.java', /./, [
    'class A {\n  void a(HttpServletRequest request) {\n    String host = request.getParameter("host");\n    Runtime.getRuntime().exec("ping " + host);\n  }\n}|command',
    'class A {\n  @GetMapping("/u")\n  List<User> find(@RequestParam String name) {\n    return jdbcTemplate.query("SELECT * FROM users WHERE name = \'" + name + "\'", mapper);\n  }\n}|SQL',
    'class A {\n  byte[] f(@PathVariable("file") String file) {\n    return Files.readAllBytes(Paths.get("data", file));\n  }\n}|opens a file',
    'class A {\n  void go(HttpServletRequest request, HttpServletResponse response) {\n    response.sendRedirect(request.getParameter("next"));\n  }\n}|sends people',
  ], [
    'class A {\n  List<User> find(@RequestParam String name) {\n    return jdbcTemplate.query("SELECT * FROM users WHERE name = ?", mapper, name);\n  }\n}',
    'class A {\n  void a(HttpServletRequest request) {\n    int id = Integer.parseInt(request.getParameter("id"));\n    st.executeQuery("SELECT * FROM t WHERE id = " + id);\n  }\n}',
    'class A {\n  byte[] f(@PathVariable String file) {\n    Path p = Paths.get("data").resolve(file).normalize();\n    if (!p.startsWith(ROOT)) throw new X();\n    return Files.readAllBytes(Paths.get("data", file));\n  }\n}',
  ]],
  ['Kotlin', 'src/A.kt', /./, [
    'fun Route.a() {\n  get("/u") {\n    val name = call.parameters["name"]\n    st.executeQuery("SELECT * FROM users WHERE name = \'$name\'")\n  }\n}|SQL',
  ], ['fun Route.a() {\n  get("/u") {\n    val id = call.parameters["id"]!!.toInt()\n    st.executeQuery("SELECT * FROM users WHERE id = $id")\n  }\n}']],
  ['C#', 'A.cs', /./, [
    'public class A : Controller {\n  public IActionResult Find([FromQuery] string name) {\n    var cmd = new SqlCommand($"SELECT * FROM Users WHERE Name = \'{name}\'", con);\n  }\n}|SQL',
    'public class A : Controller {\n  public IActionResult Go() {\n    var next = Request.Query["next"];\n    return Redirect(next);\n  }\n}|sends people',
    'handler.ServerCertificateCustomValidationCallback = (a, b, c, d) => true;|does not check who',
  ], [
    'public class A : Controller {\n  public IActionResult Find([FromQuery] string name) {\n    var cmd = new SqlCommand("SELECT * FROM Users WHERE Name = @name", con);\n    cmd.Parameters.AddWithValue("@name", name);\n  }\n}',
    'public class A : Controller {\n  public IActionResult Go() {\n    var next = Request.Query["next"];\n    return LocalRedirect(next);\n  }\n}',
    'public class A : Controller {\n  public IActionResult Find([FromQuery] string name) {\n    return db.Users.FromSqlInterpolated($"SELECT * FROM Users WHERE Name = {name}");\n  }\n}',
  ]],
  ['Ruby', 'app/controllers/a_controller.rb', /./, [
    'def show\n  @users = User.where("name = \'#{params[:name]}\'")\nend|SQL',
    'def ping\n  host = params[:host]\n  out = `ping -c 1 #{host}`\nend|command',
    'def ping\n  system("ping #{params[:host]}")\nend|command',
    'def file\n  send_file "files/#{params[:name]}"\nend|opens a file',
    'def go\n  redirect_to params[:next]\nend|sends people',
    'def create\n  User.create(params.permit!)\nend|stores everything',
  ], [
    'def show\n  @users = User.where(name: params[:name])\nend',
    'def show\n  @users = User.where("name = ?", params[:name])\nend',
    'def ping\n  system("ping", "-c", "1", params[:host])\nend',
    'def go\n  redirect_to user_path(params[:id])\nend',
    'def show\n  @users = User.where("age > #{params[:age].to_i}")\nend',
    'def list\n  sort = params[:sort]\n  sort = "name" unless %w[name age].include?(sort)\n  User.order(sort)\nend',
  ]],
];

for (const [language, file, , weak, fine] of CASES) {
  test(`${language}: a value a person sends is followed to where it acts, and safe code is left alone`, () => {
    for (const one of weak) { const [body, says] = one.split(/\|(?=[^|]*$)/); const found = newWeakSpots({ [file]: body! }); assert.ok(found.some((text) => text.includes(says!)), `${body}\nfound: ${found.join('; ') || 'nothing'}`); }
    for (const body of fine) assert.deepEqual(newWeakSpots({ [file]: body }), [], body);
  });
}

test('a value is followed into functions of other files, and a name used twice is not guessed at', () => {
  const store = 'package db\n\nfunc FindUser(ctx context.Context, name string) (*User, error) {\n\trow := pool.QueryRowContext(ctx, "SELECT * FROM users WHERE name = \'"+name+"\'")\n\treturn scan(row)\n}\n';
  const web = 'package web\n\nfunc h(w http.ResponseWriter, r *http.Request) {\n\tuser, err := db.FindUser(r.Context(), r.FormValue("name"))\n}\n';
  assert.match(newWeakSpots({ 'web/h.go': web }, { 'db/users.go': store })[0]!, /^web\/h\.go \(line 4\) hands a value a person sends to FindUser in db\/users\.go, which builds a SQL statement/);
  assert.deepEqual(newWeakSpots({ 'web/h.go': web }, { 'db/users.go': store, 'old/users.go': store }), []);
  const php = { 'src/Repo.php': '<?php\nclass Repo {\n  public function findFile($name) {\n    return file_get_contents("data/" . $name);\n  }\n}\n' };
  assert.match(newWeakSpots({ 'public/show.php': '<?php\n$repo = new Repo();\necho $repo->findFile($_GET["name"]);\n' }, php)[0]!, /show\.php \(line 3\) hands a value a person sends to findFile in src\/Repo\.php/);
});

test('what a repository already had is not reported, and tests are not read', () => {
  const body = CASES[0]![3][0]!.split('|')[0]!;
  assert.deepEqual(newWeakSpots({ 'main.go': `${body}\n// more\n` }, { 'main.go': body }), []);
  assert.deepEqual(newWeakSpots({ 'main_test.go': body }), []);
});

test('a statement with a value pasted in is found in JavaScript, Python and PHP builds too', () => {
  assert.equal(newPastedSql({ 'a.js': 'db.query(`select * from t where id = ${id}`)', 'b.js': 'db.query("select * from t where id = $1", [id])' }).length, 1);
});
