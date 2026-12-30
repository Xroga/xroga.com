(() => {
// Written by Xroga. It is part of this app and needs nothing from Xroga to run.
/**
 * A game level as a project for Godot 4 or Unity, for people who have one of them: Xroga's own code, plain JavaScript.
 * Neither is needed to play the game in the browser. The project is text files: one level file and one script that builds
 * the world from it when the game starts, so there is no scene to repair by hand.
 */

const numbers = (v, n, or) => (Array.isArray(v) && v.length === n && v.every(Number.isFinite) ? v.slice() : or);

/**
 * One shape for a level, from measures or from a map drawn in letters (# wall, P start, E opponent):
 * { name, ground: 60, map, cell: 3, walls: [{ at: [x, y, z], size: [w, h, d], colour }], player: { at, health },
 *   enemies: [{ at, health, patrol: [[x, z], ...] }], weapon: { damage, rate, mag, reload, far } }. Metres, y up.
 */
function levelData(level = {}) {
  const cell = level.cell || 3, walls = (level.walls || []).map((w) => ({ at: numbers(w.at, 3, [0, 1, 0]), size: numbers(w.size, 3, [2, 2, 2]), colour: w.colour || '#8a5a3c' }));
  let start = level.player?.at, ground = level.ground || 60;
  const enemies = (level.enemies || []).map((e) => ({ at: numbers(e.at, 3, [0, 1, -8]), health: e.health || 60, patrol: (e.patrol || []).flat() }));
  if (level.map) {
    const rows = String(level.map).replace(/\r/g, '').split('\n').filter((row) => row.length), wide = Math.max(...rows.map((r) => r.length)), high = rows.length;
    ground = Math.max(wide, high) * cell + cell * 2;
    rows.forEach((row, z) => [...row].forEach((letter, x) => {
      const at = [(x - wide / 2 + 0.5) * cell, 0, (z - high / 2 + 0.5) * cell];
      if (letter === '#') walls.push({ at: [at[0], cell / 2, at[2]], size: [cell, cell, cell], colour: '#8a5a3c' });
      else if (letter === 'P') start = [at[0], 1, at[2]];
      else if (letter === 'E') enemies.push({ at: [at[0], 1, at[2]], health: 60, patrol: [] });
    }));
  }
  return {
    name: String(level.name || 'Xroga game').replace(/["\\\r\n]/g, ' ').slice(0, 60), ground, walls, enemies,
    player: { at: numbers(start, 3, [0, 1, 8]), health: level.player?.health || 150 },
    weapon: { damage: 25, rate: 8, mag: 30, reload: 1.6, far: 90, ...level.weapon },
  };
}

const GODOT = `extends Node3D
# Made by Xroga. Everything is built from level.json when the game starts. Move WASD, look with the mouse,
# fire with the left button, R reloads, Space jumps, Esc frees the mouse.

var level = {}
var player
var eye
var hands
var label
var enemies = []
var health = 0.0
var ammo = 0
var loading = 0.0
var cooldown = 0.0
var score = 0
var over = false
var ways = AStarGrid2D.new()

func _ready():
	level = JSON.parse_string(FileAccess.get_file_as_string("res://level.json"))
	health = float(level.player.health)
	ammo = int(level.weapon.mag)
	_world()
	_grid()
	_player()
	for spec in level.enemies:
		_enemy(spec)
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _vec(a):
	return Vector3(a[0], a[1], a[2])

func _box(size, at, colour, solid = true):
	var body = StaticBody3D.new() if solid else Node3D.new()
	var mesh = MeshInstance3D.new()
	var shape = BoxMesh.new()
	shape.size = size
	var paint = StandardMaterial3D.new()
	paint.albedo_color = Color(colour)
	shape.material = paint
	mesh.mesh = shape
	body.add_child(mesh)
	if solid:
		var hit = CollisionShape3D.new()
		var box = BoxShape3D.new()
		box.size = size
		hit.shape = box
		body.add_child(hit)
	body.position = at
	return body

func _world():
	var sun = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-50, -35, 0)
	sun.shadow_enabled = true
	add_child(sun)
	var air = Environment.new()
	var sky = Sky.new()
	sky.sky_material = ProceduralSkyMaterial.new()
	air.background_mode = Environment.BG_SKY
	air.sky = sky
	air.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	air.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	air.glow_enabled = true
	var around = WorldEnvironment.new()
	around.environment = air
	add_child(around)
	var size = float(level.ground)
	add_child(_box(Vector3(size, 1, size), Vector3(0, -0.5, 0), "#7d7462"))
	for wall in level.walls:
		add_child(_box(_vec(wall.size), _vec(wall.at), wall.colour))

# A grid of one-metre squares, so opponents find their way round walls.
func _grid():
	var half = int(float(level.ground) / 2.0)
	ways.region = Rect2i(-half, -half, half * 2, half * 2)
	ways.cell_size = Vector2(1, 1)
	ways.offset = Vector2(0.5, 0.5)
	ways.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	ways.update()
	for wall in level.walls:
		if wall.at[1] + wall.size[1] / 2.0 < 0.35:
			continue
		for x in range(int(floor(wall.at[0] - wall.size[0] / 2.0 - 0.4)), int(ceil(wall.at[0] + wall.size[0] / 2.0 + 0.4))):
			for z in range(int(floor(wall.at[2] - wall.size[2] / 2.0 - 0.4)), int(ceil(wall.at[2] + wall.size[2] / 2.0 + 0.4))):
				if ways.is_in_bounds(x, z) and abs(x + 0.5 - wall.at[0]) < wall.size[0] / 2.0 + 0.4 and abs(z + 0.5 - wall.at[2]) < wall.size[2] / 2.0 + 0.4:
					ways.set_point_solid(Vector2i(x, z))

func _next(from, to):
	var a = Vector2i(int(floor(from.x)), int(floor(from.z)))
	var b = Vector2i(int(floor(to.x)), int(floor(to.z)))
	if not ways.is_in_boundsv(a) or not ways.is_in_boundsv(b):
		return to
	var path = ways.get_point_path(a, b, true)
	if path.size() < 2:
		return to
	return Vector3(path[1].x, from.y, path[1].y)

func _capsule(body, colour, visible_body):
	var hit = CollisionShape3D.new()
	var capsule = CapsuleShape3D.new()
	capsule.radius = 0.35
	capsule.height = 1.8
	hit.shape = capsule
	body.add_child(hit)
	if visible_body:
		var mesh = MeshInstance3D.new()
		var shape = CapsuleMesh.new()
		shape.radius = 0.35
		shape.height = 1.8
		var paint = StandardMaterial3D.new()
		paint.albedo_color = Color(colour)
		shape.material = paint
		mesh.mesh = shape
		body.add_child(mesh)

func _player():
	player = CharacterBody3D.new()
	_capsule(player, "#2f5d8a", false)
	player.position = _vec(level.player.at)
	eye = Camera3D.new()
	eye.position = Vector3(0, 0.7, 0)
	eye.fov = 75
	player.add_child(eye)
	hands = _box(Vector3(0.05, 0.07, 0.3), Vector3(0.2, -0.2, -0.45), "#4a5240", false)
	hands.add_child(_box(Vector3(0.022, 0.022, 0.2), Vector3(0, 0.008, -0.24), "#3a3f46", false))
	hands.add_child(_box(Vector3(0.035, 0.11, 0.045), Vector3(0, -0.08, 0.05), "#2a211b", false))
	hands.add_child(_box(Vector3(0.03, 0.12, 0.05), Vector3(0, -0.08, -0.07), "#3a3f46", false))
	eye.add_child(hands)
	add_child(player)
	var screen = CanvasLayer.new()
	label = Label.new()
	label.position = Vector2(24, 16)
	label.add_theme_font_size_override("font_size", 24)
	screen.add_child(label)
	var aim = Label.new()
	aim.text = "+"
	aim.set_anchors_preset(Control.PRESET_CENTER)
	aim.add_theme_font_size_override("font_size", 28)
	screen.add_child(aim)
	add_child(screen)

func _enemy(spec):
	var body = CharacterBody3D.new()
	_capsule(body, "#8c2f2a", true)
	body.position = _vec(spec.at)
	add_child(body)
	enemies.append({"body": body, "health": float(spec.health), "patrol": spec.patrol, "spot": 0, "wait": 1.0, "seen": null, "idle": 0.0, "down": false})

func _ray(from, to, skip):
	var query = PhysicsRayQueryParameters3D.create(from, to)
	query.exclude = [skip.get_rid()]
	return get_world_3d().direct_space_state.intersect_ray(query)

func _unhandled_input(event):
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		player.rotate_y(-event.relative.x * 0.0025)
		eye.rotation.x = clamp(eye.rotation.x - event.relative.y * 0.0025, -1.4, 1.4)
	if event is InputEventKey and event.pressed and event.physical_keycode == KEY_ESCAPE:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if event is InputEventMouseButton and event.pressed:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _fire():
	ammo -= 1
	cooldown = 1.0 / float(level.weapon.rate)
	hands.position.z = -0.38
	var from = eye.global_position
	var way = -eye.global_transform.basis.z
	var hit = _ray(from, from + way * float(level.weapon.far), player)
	if hit.is_empty():
		return
	for foe in enemies:
		if foe.body == hit.collider and not foe.down:
			var head = hit.position.y > foe.body.global_position.y + 0.55
			foe.health -= float(level.weapon.damage) * (2.0 if head else 1.0)
			foe.seen = player.global_position
			if foe.health <= 0:
				foe.down = true
				score += 100
				foe.body.rotation.x = PI / 2
				foe.body.collision_layer = 0

func _physics_process(delta):
	if over:
		if Input.is_physical_key_pressed(KEY_ENTER):
			get_tree().reload_current_scene()
		return
	var push = Vector2.ZERO
	push.x = float(Input.is_physical_key_pressed(KEY_D)) - float(Input.is_physical_key_pressed(KEY_A))
	push.y = float(Input.is_physical_key_pressed(KEY_S)) - float(Input.is_physical_key_pressed(KEY_W))
	var way = player.transform.basis * Vector3(push.x, 0, push.y).normalized() * 5.0
	player.velocity.x = way.x
	player.velocity.z = way.z
	if not player.is_on_floor():
		player.velocity.y -= 18.0 * delta
	elif Input.is_physical_key_pressed(KEY_SPACE):
		player.velocity.y = 6.5
	player.move_and_slide()
	cooldown -= delta
	hands.position.z = lerp(hands.position.z, -0.45, 1.0 - exp(-delta * 14))
	if loading > 0:
		loading -= delta
		if loading <= 0:
			ammo = int(level.weapon.mag)
	elif ammo <= 0 or (Input.is_physical_key_pressed(KEY_R) and ammo < int(level.weapon.mag)):
		loading = float(level.weapon.reload)
	elif Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT) and cooldown <= 0:
		_fire()
	var left = 0
	for foe in enemies:
		if foe.down:
			continue
		left += 1
		_think(foe, delta)
	label.text = "Health %d    Ammo %s    Score %d    Left %d" % [ceil(health), "..." if loading > 0 else str(ammo), score, left]
	if health <= 0 or (left == 0 and enemies.size() > 0):
		over = true
		label.text = ("You lost" if health <= 0 else "You won") + "    Score %d    Press Enter" % score

func _think(foe, delta):
	var body = foe.body
	var to = player.global_position - body.global_position
	var sight = _ray(body.global_position + Vector3(0, 0.6, 0), player.global_position + Vector3(0, 0.4, 0), body)
	var sees = to.length() < 30 and not sight.is_empty() and sight.collider == player
	var goal = null
	if sees:
		foe.seen = player.global_position
		foe.wait -= delta
		if to.length() > 9:
			goal = player.global_position
		if foe.wait <= 0:
			foe.wait = 0.6
			if randf() < 0.6:
				health -= 8.0
	elif foe.seen == null and foe.patrol.size() < 2:
		# With nowhere to walk, an opponent comes looking after a while.
		foe.idle += delta
		if foe.idle > 4.0:
			foe.idle = 0.0
			foe.seen = player.global_position
	elif foe.seen != null:
		goal = foe.seen
		if body.global_position.distance_to(goal) < 1.0:
			foe.seen = null
	elif foe.patrol.size() >= 2:
		goal = Vector3(foe.patrol[foe.spot], body.global_position.y, foe.patrol[foe.spot + 1])
		if body.global_position.distance_to(goal) < 0.6:
			foe.spot = (foe.spot + 2) % foe.patrol.size()
	var walk = Vector3.ZERO
	if goal != null:
		walk = _next(body.global_position, goal) - body.global_position
		walk.y = 0
		walk = walk.normalized() * 3.0
	body.velocity.x = walk.x
	body.velocity.z = walk.z
	if not body.is_on_floor():
		body.velocity.y -= 18.0 * delta
	body.move_and_slide()
`;

const UNITY = `// Made by Xroga. Press Play in any empty scene: the world is built from Resources/level.json.
// Move WASD, look with the mouse, fire with the left button, R reloads, Space jumps, Esc frees the mouse.
// Uses the classic input: Project Settings > Player > Active Input Handling > "Both".
using System;
using System.Collections.Generic;
using UnityEngine;

public class XrogaGame : MonoBehaviour
{
    [Serializable] public class Wall { public float[] at; public float[] size; public string colour; }
    [Serializable] public class Foe { public float[] at; public float health; public float[] patrol; }
    [Serializable] public class Start_ { public float[] at; public float health; }
    [Serializable] public class Weapon { public float damage; public float rate; public int mag; public float reload; public float far; }
    [Serializable] public class Level { public string name; public float ground; public Wall[] walls; public Foe[] enemies; public Start_ player; public Weapon weapon; }

    class Enemy { public CharacterController body; public float health; public float[] patrol; public int spot; public float wait = 1f; public Vector3? seen; public bool down; }

    Level level;
    CharacterController player;
    Camera eye;
    Transform hands;
    readonly List<Enemy> enemies = new List<Enemy>();
    float health, loading, cooldown, pitch, fall;
    int ammo, score;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Begin() { new GameObject("XrogaGame").AddComponent<XrogaGame>(); }

    static Vector3 Vec(float[] a) { return new Vector3(a[0], a[1], -a[2]); }

    static GameObject Box(Vector3 size, Vector3 at, string colour)
    {
        var box = GameObject.CreatePrimitive(PrimitiveType.Cube);
        box.transform.localScale = size;
        box.transform.position = at;
        Color paint;
        if (ColorUtility.TryParseHtmlString(colour, out paint)) box.GetComponent<Renderer>().material.color = paint;
        return box;
    }

    void Start()
    {
        level = JsonUtility.FromJson<Level>(Resources.Load<TextAsset>("level").text);
        health = level.player.health;
        ammo = level.weapon.mag;
        foreach (var old in FindObjectsByType<Camera>(FindObjectsSortMode.None)) old.gameObject.SetActive(false);
        var sun = new GameObject("Sun").AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.shadows = LightShadows.Soft;
        sun.transform.rotation = Quaternion.Euler(50, -35, 0);
        Box(new Vector3(level.ground, 1, level.ground), new Vector3(0, -0.5f, 0), "#7d7462");
        foreach (var wall in level.walls) Box(new Vector3(wall.size[0], wall.size[1], wall.size[2]), Vec(wall.at), wall.colour);

        player = new GameObject("Player").AddComponent<CharacterController>();
        player.height = 1.8f;
        player.radius = 0.35f;
        player.transform.position = Vec(level.player.at);
        eye = new GameObject("Eye").AddComponent<Camera>();
        eye.gameObject.AddComponent<AudioListener>();
        eye.transform.SetParent(player.transform, false);
        eye.transform.localPosition = new Vector3(0, 0.7f, 0);
        eye.fieldOfView = 70;
        eye.nearClipPlane = 0.05f;
        var gun = Box(new Vector3(0.08f, 0.1f, 0.55f), Vector3.zero, "#3a3f46");
        Destroy(gun.GetComponent<Collider>());
        gun.transform.SetParent(eye.transform, false);
        gun.transform.localPosition = new Vector3(0.22f, -0.2f, 0.45f);
        hands = gun.transform;

        foreach (var spec in level.enemies)
        {
            var shape = GameObject.CreatePrimitive(PrimitiveType.Capsule);
            Destroy(shape.GetComponent<Collider>());
            shape.GetComponent<Renderer>().material.color = new Color(0.55f, 0.18f, 0.16f);
            var body = new GameObject("Enemy").AddComponent<CharacterController>();
            body.height = 1.8f;
            body.radius = 0.35f;
            body.transform.position = Vec(spec.at);
            shape.transform.SetParent(body.transform, false);
            shape.transform.localScale = new Vector3(0.7f, 0.9f, 0.7f);
            enemies.Add(new Enemy { body = body, health = spec.health, patrol = spec.patrol });
        }
        Cursor.lockState = CursorLockMode.Locked;
    }

    int Left() { var n = 0; foreach (var foe in enemies) if (!foe.down) n++; return n; }

    bool Over() { return health <= 0 || (enemies.Count > 0 && Left() == 0); }

    void Update()
    {
        if (player == null) return;
        if (Over())
        {
            if (Input.GetKeyDown(KeyCode.Return)) UnityEngine.SceneManagement.SceneManager.LoadScene(UnityEngine.SceneManagement.SceneManager.GetActiveScene().buildIndex);
            return;
        }
        if (Input.GetKeyDown(KeyCode.Escape)) Cursor.lockState = CursorLockMode.None;
        if (Input.GetMouseButtonDown(0)) Cursor.lockState = CursorLockMode.Locked;
        player.transform.Rotate(0, Input.GetAxis("Mouse X") * 2f, 0);
        pitch = Mathf.Clamp(pitch - Input.GetAxis("Mouse Y") * 2f, -80, 80);
        eye.transform.localRotation = Quaternion.Euler(pitch, 0, 0);
        var push = player.transform.right * Input.GetAxisRaw("Horizontal") + player.transform.forward * Input.GetAxisRaw("Vertical");
        fall = player.isGrounded ? (Input.GetKey(KeyCode.Space) ? 6.5f : -1f) : fall - 18f * Time.deltaTime;
        player.Move((push.normalized * 5f + Vector3.up * fall) * Time.deltaTime);

        cooldown -= Time.deltaTime;
        hands.localPosition = Vector3.Lerp(hands.localPosition, new Vector3(0.22f, -0.2f, 0.45f), 1f - Mathf.Exp(-Time.deltaTime * 14f));
        if (loading > 0) { loading -= Time.deltaTime; if (loading <= 0) ammo = level.weapon.mag; }
        else if (ammo <= 0 || (Input.GetKeyDown(KeyCode.R) && ammo < level.weapon.mag)) loading = level.weapon.reload;
        else if (Input.GetMouseButton(0) && cooldown <= 0) Fire();

        foreach (var foe in enemies) if (!foe.down) Think(foe);
    }

    void Fire()
    {
        ammo--;
        cooldown = 1f / level.weapon.rate;
        hands.localPosition = new Vector3(0.22f, -0.2f, 0.38f);
        RaycastHit hit;
        if (!Physics.Raycast(eye.transform.position + eye.transform.forward * 0.4f, eye.transform.forward, out hit, level.weapon.far)) return;
        foreach (var foe in enemies)
        {
            if (foe.down || hit.collider != foe.body) continue;
            var head = hit.point.y > foe.body.transform.position.y + 0.55f;
            foe.health -= level.weapon.damage * (head ? 2f : 1f);
            foe.seen = player.transform.position;
            if (foe.health <= 0) { foe.down = true; score += 100; foe.body.enabled = false; foe.body.transform.Rotate(90, 0, 0); }
        }
    }

    void Think(Enemy foe)
    {
        var at = foe.body.transform.position;
        var to = player.transform.position - at;
        RaycastHit hit;
        var sees = to.magnitude < 30 && Physics.Raycast(at + Vector3.up * 0.6f + to.normalized * 0.45f, to.normalized, out hit, 30) && hit.collider == player;
        Vector3? goal = null;
        if (sees)
        {
            foe.seen = player.transform.position;
            foe.wait -= Time.deltaTime;
            if (to.magnitude > 9) goal = player.transform.position;
            if (foe.wait <= 0) { foe.wait = 0.6f; if (UnityEngine.Random.value < 0.6f) health -= 8; }
        }
        else if (foe.seen.HasValue)
        {
            goal = foe.seen;
            if (Vector3.Distance(at, foe.seen.Value) < 1f) foe.seen = null;
        }
        else if (foe.patrol != null && foe.patrol.Length >= 2)
        {
            goal = new Vector3(foe.patrol[foe.spot], at.y, -foe.patrol[foe.spot + 1]);
            if (Vector3.Distance(at, goal.Value) < 0.6f) foe.spot = (foe.spot + 2) % foe.patrol.Length;
        }
        var walk = Vector3.zero;
        if (goal.HasValue) { walk = goal.Value - at; walk.y = 0; walk = walk.normalized * 3f; }
        foe.body.Move((walk + Vector3.down * 4f) * Time.deltaTime);
    }

    void OnGUI()
    {
        if (level == null) return;
        var style = new GUIStyle(GUI.skin.label) { fontSize = 24 };
        var text = Over() ? (health <= 0 ? "You lost" : "You won") + "    Score " + score + "    Press Enter"
            : "Health " + Mathf.CeilToInt(health) + "    Ammo " + (loading > 0 ? "..." : ammo.ToString()) + "    Score " + score + "    Left " + Left();
        GUI.Label(new Rect(24, 16, 900, 40), text, style);
        GUI.Label(new Rect(Screen.width / 2 - 8, Screen.height / 2 - 18, 30, 40), "+", style);
    }
}
`;

/** The project's files as { path: text }: engineProject('godot' or 'unity', level). */
function engineProject(engine, level) {
  const data = levelData(level), json = `${JSON.stringify(data, null, 2)}\n`;
  if (engine === 'godot') {
    return {
      'project.godot': `config_version=5\n\n[application]\n\nconfig/name="${data.name}"\nrun/main_scene="res://main.tscn"\n\n[display]\n\nwindow/size/viewport_width=1280\nwindow/size/viewport_height=720\n`,
      'main.tscn': '[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://main.gd" id="1"]\n\n[node name="Main" type="Node3D"]\nscript = ExtResource("1")\n',
      'main.gd': GODOT, 'level.json': json,
      'README.txt': `${data.name}\n\nOpen Godot 4, choose Import, pick project.godot, then press Play (F5).\nChange level.json to change the level.\n`,
    };
  }
  if (engine === 'unity') {
    return {
      'Assets/Scripts/XrogaGame.cs': UNITY, 'Assets/Resources/level.json': json,
      'README.txt': `${data.name}\n\nIn Unity 2023 or later make a new 3D project and copy the Assets folder into it.\nIn Project Settings > Player set Active Input Handling to Both, then press Play.\nChange Assets/Resources/level.json to change the level.\n`,
    };
  }
  throw new Error('engineProject takes "godot" or "unity"');
}

/** Files as one .zip to hand to the person: zipFiles({ path: text or bytes }) gives a Uint8Array (stored, not squeezed). */
function zipFiles(files) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const sum = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const text = new TextEncoder(), parts = [], list = [];
  const record = (size, fields) => { const view = new DataView(new ArrayBuffer(size)); let at = 0; for (const [bytes, value] of fields) { if (bytes === 4) view.setUint32(at, value, true); else view.setUint16(at, value, true); at += bytes; } return new Uint8Array(view.buffer); };
  let offset = 0;
  for (const [path, content] of Object.entries(files)) {
    const name = text.encode(path), data = typeof content === 'string' ? text.encode(content) : content, crc = sum(data);
    const local = record(30, [[4, 0x04034b50], [2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 33], [4, crc], [4, data.length], [4, data.length], [2, name.length], [2, 0]]);
    list.push(record(46, [[4, 0x02014b50], [2, 20], [2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 33], [4, crc], [4, data.length], [4, data.length], [2, name.length], [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), name);
    parts.push(local, name, data); offset += local.length + name.length + data.length;
  }
  const size = list.reduce((n, part) => n + part.length, 0), count = list.length / 2;
  const all = [...parts, ...list, record(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, size], [4, offset], [2, 0]])];
  const out = new Uint8Array(all.reduce((n, part) => n + part.length, 0));
  let at = 0; for (const part of all) { out.set(part, at); at += part.length; }
  return out;
}
window.xrogaEngines = { engineProject, levelData, zipFiles };
})();
