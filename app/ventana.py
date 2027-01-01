#!/usr/bin/env python3
"""The installer's window, and the uninstaller's: drawn with the GTK
that SteamOS brings. Usage: ventana.py install|uninstall SCRIPT LOGO. SCRIPT does the
work and prints how far it is (0-100), or a line starting with "!" when it fails.
Leaves with 3 when the installer is asked to uninstall.
The texts come in the environment. Fails where no window can be shown."""
import os
import sys

os.environ["GSK_RENDERER"] = "cairo"  # plain drawing: does not depend on the graphics driver
try:
    import gi
    for name, version in (("Gdk", "4.0"), ("Graphene", "1.0"), ("Gsk", "4.0"), ("Gtk", "4.0"), ("Pango", "1.0")):
        gi.require_version(name, version)
    from gi.repository import Gdk, Gio, GLib, Graphene, Gsk, Gtk, Pango
    if not Gtk.init_check():
        raise ImportError("no screen")
except (ImportError, ValueError):
    sys.exit(1)

MODE, SCRIPT, LOGO = sys.argv[1:4]
TEXT = os.environ.get
FONT = "Adwaita Sans"  # Inter, under the name it has in GTK: it always comes with it
STYLE = """
window { background: transparent; }
.card { min-width: 760px; min-height: 480px; margin: 26px; border: 1px solid rgba(255,255,255,.8); border-radius: 20px; color: #14181d;
  font-family: "Adwaita Sans", "Noto Sans", sans-serif;
  background: radial-gradient(ellipse 70% 90% at 50% 45%, #fff 30%, #d5d9e0);
  box-shadow: 0 8px 24px rgba(0,0,0,.45); }
.name { font-size: 23px; font-weight: 700; letter-spacing: -.5px; }
.about { font-size: 16px; color: #5b6672; }
.strong { font-size: 16px; font-weight: 650; color: #14181d; }
.tab { min-width: 48px; min-height: 48px; border-radius: 13px; background: #14181d; box-shadow: 0 6px 14px rgba(0,0,0,.2); }
.value { margin: -8px -2px -8px 0; font-size: 44px; font-weight: 800; letter-spacing: -2px; font-feature-settings: "tnum"; }
.logo { filter: drop-shadow(0 18px 20px rgba(27,42,58,.25)); }
.off { opacity: .45; }
button { min-height: 28px; padding: 10px 28px; border: none; border-radius: 14px; color: #fff; text-shadow: none;
  font-size: 16px; font-weight: 650; outline: 2px solid transparent; outline-offset: 3px; transition: all .18s;
  background: #14181d; box-shadow: 0 8px 20px rgba(0,0,0,.2); }
button:hover { background: #2d353e; }
button:focus-visible { outline-color: rgba(20,24,29,.45); }
button.close { min-width: 34px; min-height: 34px; padding: 0; margin: 14px; border-radius: 10px;
  background: rgba(0,0,0,.05); box-shadow: none; }
button.close:hover, button.close:focus-visible { background: rgba(0,0,0,.14); }
button.light { color: #14181d; background: rgba(255,255,255,.75); box-shadow: inset 0 0 0 1px rgba(20,24,29,.14), 0 4px 12px rgba(0,0,0,.07); }
button.light:hover { background: #fff; box-shadow: inset 0 0 0 1px rgba(20,24,29,.3), 0 6px 16px rgba(0,0,0,.12); }
button.link { padding: 6px 16px 6px 13px; border-radius: 22px; font-size: 15px; }
switch { border: 1px solid rgba(20,24,29,.12); border-radius: 20px; background: rgba(20,24,29,.16); box-shadow: none; }
switch:checked { background: #14181d; }
switch > slider { min-width: 21px; min-height: 21px; margin: 3px; border-radius: 50%; border: none; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.35); }
"""
# Name, icon (24x24; the ones of the panel and of the project page), colour, thickness of the line (0: filled).
LINKS = {
    "W_GITHUB": ("GitHub", "M9 19c-4.3 1.3-4.3-2.2-6-2.7M15 22v-3.4c0-1 .1-1.4-.5-2 3-.3 6.2-1.5 6.2-6.8a5.2 5.2 0 0 0-1.4-3.6 4.8 4.8 0 0 0-.1-3.6S18.1 2.2 15.5 4a13 13 0 0 0-7 0C5.9 2.2 4.8 2.6 4.8 2.6a4.8 4.8 0 0 0-.1 3.6 5.2 5.2 0 0 0-1.4 3.6c0 5.3 3.2 6.5 6.2 6.8-.5.5-.6 1.1-.5 2V22", "#14181d", 1.9),
    "W_KOFI": ("Ko-fi", "M11.351 2.715c-2.7 0-4.986.025-6.83.26C2.078 3.285 0 5.154 0 8.61c0 3.506.182 6.13 1.585 8.493 1.584 2.701 4.233 4.182 7.662 4.182h.83c4.209 0 6.494-2.234 7.637-4a9.5 9.5 0 0 0 1.091-2.338C21.792 14.688 24 12.22 24 9.208v-.415c0-3.247-2.13-5.507-5.792-5.87-1.558-.156-2.65-.208-6.857-.208m0 1.947c4.208 0 5.09.052 6.571.182 2.624.311 4.13 1.584 4.13 4v.39c0 2.156-1.792 3.844-3.87 3.844h-.935l-.156.649c-.208 1.013-.597 1.818-1.039 2.546-.909 1.428-2.545 3.064-5.922 3.064h-.805c-2.571 0-4.831-.883-6.078-3.195-1.09-2-1.298-4.155-1.298-7.506 0-2.181.857-3.402 3.012-3.714 1.533-.233 3.559-.26 6.39-.26m6.547 2.287c-.416 0-.65.234-.65.546v2.935c0 .311.234.545.65.545 1.324 0 2.051-.754 2.051-2s-.727-2.026-2.052-2.026m-10.39.182c-1.818 0-3.013 1.48-3.013 3.142 0 1.533.858 2.857 1.949 3.897.727.701 1.87 1.429 2.649 1.896a1.47 1.47 0 0 0 1.507 0c.78-.467 1.922-1.195 2.623-1.896 1.117-1.039 1.974-2.364 1.974-3.897 0-1.662-1.247-3.142-3.039-3.142-1.065 0-1.792.545-2.338 1.298-.493-.753-1.246-1.298-2.312-1.298", "#ff5e5b", 0),
}
TAB = "M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 1.98 2 1.98h18c1.1 0 2-.88 2-1.98V5c0-1.1-.9-2-2-2zm0 16.01H3V4.98h18v14.03z"  # the icon of our tab on the quick access menu
# The card is 760x480: the same margin all round, and a head and a foot of the same height. The logo
# goes halfway between the top and the foot, and the letters at its height, or under the head if they are many.
CARD, MARGIN, BAR = (760, 480), 44, 48
WIDTH, HEIGHT = 376, 252  # the room for the big letters
CAPITAL = 8 / 11  # how tall a capital is in this font
SEEN = (8 / 420, 30 / 420, 411 / 420, 390 / 420)  # the logo without its transparent edges: left, top, right, bottom


def label(text, style):
    made = Gtk.Label(label=text, wrap=True, natural_wrap_mode=Gtk.NaturalWrapMode.NONE, xalign=0, max_width_chars=44)
    made.add_css_class(style)
    return made


class Words(Gtk.Widget):
    """The big letters, as large as they fit; `part` (0-1) of them is dark, line after line, and the rest pale."""
    def __init__(self, lines, size):
        super().__init__(halign=Gtk.Align.START, valign=Gtk.Align.START, margin_start=MARGIN)
        self.part = 1.0
        while True:
            self.lines = [self.line(text, size) for text in lines]
            fits = all(one.get_pixel_extents()[0].width <= WIDTH for one in self.lines)
            # Only sizes whose capitals measure whole pixels: in the others, the strokes of the D show where they cross.
            whole = abs(size * CAPITAL - round(size * CAPITAL)) < .1
            if size <= 30 or whole and fits and len(lines) * size <= HEIGHT:
                break
            size -= 1
        self.step = size
        # From the top of the first capital to the foot of the last line: what the eye takes as its height.
        self.tall = round((len(lines) - 1 + CAPITAL) * size)
        self.set_size_request(WIDTH, self.tall)

    def line(self, text, size):
        made = self.create_pango_layout(text)
        font = Pango.FontDescription(FONT + ", Noto Sans")
        font.set_weight(Pango.Weight.ULTRABOLD)
        font.set_absolute_size(size * Pango.SCALE)
        made.set_font_description(font)
        close = Pango.AttrList()
        close.insert(Pango.attr_letter_spacing_new(int(-size * .054 * Pango.SCALE)))
        made.set_attributes(close)
        return made

    def fill(self, part):
        self.part = part
        self.queue_draw()

    def do_snapshot(self, snapshot):
        for at, line in enumerate(self.lines):
            ink = line.get_pixel_extents()[0]
            dark = ink.width * max(0, min(1, self.part * len(self.lines) - at))
            snapshot.save()
            # Every line starts exactly at the margin and sits on its own step, whatever the font leaves around.
            snapshot.translate(Graphene.Point().init(-ink.x, at * self.step + round(CAPITAL * self.step) - line.get_baseline() / Pango.SCALE))
            for start, end, tone in ((-9, dark, "#14181d"), (dark, ink.width + 9, "rgba(20,24,29,.12)")):
                if end <= 0 or start >= ink.width:  # none of that tone
                    continue
                color = Gdk.RGBA()
                color.parse(tone)
                snapshot.push_clip(Graphene.Rect().init(ink.x + start, -40, (end if end < ink.width else ink.width + 9) - start, 300))
                snapshot.append_layout(line, color)
                snapshot.pop()
            snapshot.restore()


class Logo(Gtk.Widget):
    """The logo, with what is seen of it `x`, `y` from the corner of the card."""
    def __init__(self, texture, size, x, y):
        super().__init__(halign=Gtk.Align.START, valign=Gtk.Align.START, margin_start=round(x - SEEN[0] * size), margin_top=round(y - SEEN[1] * size))
        self.texture, self.size = texture, size
        self.set_size_request(size, size)

    def do_snapshot(self, snapshot):  # the default way of shrinking it leaves jagged edges
        snapshot.append_scaled_texture(self.texture, Gsk.ScalingFilter.TRILINEAR, Graphene.Rect().init(0, 0, self.size, self.size))


class Icon(Gtk.Widget):
    def __init__(self, path, colour, line, size=20):
        super().__init__(halign=Gtk.Align.CENTER, valign=Gtk.Align.CENTER)
        self.path, self.line, self.colour = Gsk.Path.parse(path), line, Gdk.RGBA()
        self.colour.parse(colour)
        self.size = size
        self.set_size_request(size, size)

    def do_snapshot(self, snapshot):
        snapshot.scale(self.size / 24, self.size / 24)
        if self.line:
            stroke = Gsk.Stroke.new(self.line)
            stroke.set_line_cap(Gsk.LineCap.ROUND)
            stroke.set_line_join(Gsk.LineJoin.ROUND)
            snapshot.append_stroke(self.path, stroke, self.colour)
        else:
            snapshot.append_fill(self.path, Gsk.FillRule.WINDING, self.colour)


def browse(address):
    """SteamOS's default browser may be just a shortcut to install one: a browser that is there goes first."""
    kind = "x-scheme-handler/https"
    for browser in (Gio.AppInfo.get_default_for_type(kind, True), *Gio.AppInfo.get_all_for_type(kind)):
        if browser and "appstream://" not in (browser.get_commandline() or ""):
            try:
                if browser.launch_uris([address], None):
                    return
            except GLib.Error:
                pass
    Gio.Subprocess.new(["xdg-open", address], Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE)


def link(variable):
    """A button that opens a page in the browser."""
    name, path, colour, line = LINKS[variable]
    inside = Gtk.Box(spacing=9)
    inside.append(Icon(path, colour, line))
    inside.append(Gtk.Label(label=name))
    made = Gtk.Button(child=inside, valign=Gtk.Align.CENTER, tooltip_text=TEXT(variable).removeprefix("https://"))
    made.add_css_class("light")
    made.add_css_class("link")
    made.connect("clicked", lambda _: browse(TEXT(variable)))
    return made


def sentence(text):
    """The big letters of a message: a word on each line, short ones together."""
    lines = []
    for word in text.split():
        if lines and len(lines[-1]) + len(word) < 9:
            lines[-1] += " " + word
        else:
            lines.append(word)
    return lines


class Window:
    def __init__(self, app):
        provider = Gtk.CssProvider()
        provider.load_from_data(STYLE.encode())
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), provider, Gtk.STYLE_PROVIDER_PRIORITY_USER)
        self.logo = Gdk.Texture.new_from_filename(LOGO)  # kept: uninstalling removes the file
        self.window = Gtk.ApplicationWindow(application=app, title="Steam PiP", decorated=False, resizable=False)
        self.card = Gtk.Overlay()
        self.card.add_css_class("card")
        self.window.set_child(Gtk.WindowHandle(child=self.card))  # it can be dragged from anywhere
        self.erase = Gtk.Switch(valign=Gtk.Align.CENTER)
        self.close = Gtk.Button(child=Icon("M6 6L18 18M18 6L6 18", "#4a5460", 2, 18), tooltip_text=TEXT("W_CLOSE"), halign=Gtk.Align.END, valign=Gtk.Align.START)
        self.close.add_css_class("close")
        self.close.connect("clicked", lambda _: self.window.close())
        self.window.connect("close-request", lambda _: self.working)  # not halfway
        self.card.add_overlay(self.close)
        self.working, self.now, self.goal, self.problem = False, 0.0, 0.0, ""
        self.welcome()
        self.window.present()
        self.window.get_surface().set_icon_list([self.logo])  # in the taskbar; it has to be square

    def show(self, words, about, corner, off=False, other=None, links=()):
        """The logo, the big letters, a line below on the left and, on the right, a button (text, action) or the percentage.
        `other` is a second button, paler; `links`, the pages offered under the letters."""
        start, end = Gtk.Align.START, Gtk.Align.END
        self.window.set_default_widget(None)  # the previous button is about to go
        page = Gtk.Overlay()
        foot_top = CARD[1] - MARGIN - BAR
        small, big = round(BAR / (SEEN[3] - SEEN[1])), 284
        mark = Logo(self.logo, small, MARGIN, MARGIN)
        name = Gtk.CenterBox(halign=start, valign=start, height_request=BAR, margin_start=MARGIN + round((SEEN[2] - SEEN[0]) * small) + 12, margin_top=MARGIN)
        name.set_start_widget(label("Steam PiP", "name"))
        picture = Logo(self.logo, big, CARD[0] - MARGIN - (SEEN[2] - SEEN[0]) * big, (foot_top - (SEEN[3] - SEEN[1]) * big) / 2)
        picture.add_css_class("off" if off else "logo")
        self.words = words
        gap, pill = round(words.step * .2) + 22, 40  # the tails of the letters, and air
        top = max(MARGIN + BAR + 34, round((foot_top - words.tall - (gap + pill if links else 0)) / 2))
        words.set_margin_top(top)
        foot = Gtk.CenterBox(valign=end, height_request=BAR, margin_start=MARGIN, margin_end=MARGIN, margin_bottom=MARGIN)
        about.set_margin_end(20)
        about.set_valign(Gtk.Align.CENTER)
        foot.set_start_widget(about)
        if isinstance(corner, tuple):
            text, run = corner
            corner = Gtk.Button(label=text)
            corner.connect("clicked", lambda _: run())
            self.window.set_default_widget(corner)
        ends = Gtk.Box(spacing=12, valign=Gtk.Align.CENTER)
        if other:
            text, run_other = other
            button = Gtk.Button(label=text)
            button.add_css_class("light")
            button.connect("clicked", lambda _: run_other())
            ends.append(button)
        corner.set_valign(Gtk.Align.CENTER)
        ends.append(corner)
        foot.set_end_widget(ends)
        pages = Gtk.Box(spacing=10, halign=start, valign=start, margin_start=MARGIN, margin_top=top + words.tall + gap)
        for one in links:
            pages.append(link(one))
        for part in (picture, mark, name, words, pages, foot):
            page.add_overlay(part)
        self.card.set_child(page)
        self.close.set_visible(not self.working)

    def welcome(self):
        if MODE == "uninstall":
            row = Gtk.Box(spacing=14)
            row.append(self.erase)
            row.append(label(TEXT("W_ERASE"), "about"))
            self.show(Words([TEXT("W_ASK")], 84), row, (TEXT("W_YES"), self.start))
        elif TEXT("W_HAVE"):  # it is already installed
            self.show(Words(sentence(TEXT("W_HAVE")), 84), label(TEXT("W_ABOUT"), "about"), (TEXT("W_YES"), self.start), other=(TEXT("W_REMOVE"), self.remove))
        else:
            self.show(Words(TEXT("W_WORDS").split(), 84), label(TEXT("W_ABOUT"), "about"), (TEXT("W_YES"), self.start))

    def start(self):
        self.working, self.now, self.goal, self.problem = True, 0.0, 0.0, ""
        self.value = label("0%", "value")
        self.show(Words(TEXT("W_WORDS").split(), 84), label(TEXT("W_WORKING"), "about"), self.value)
        self.fill()
        GLib.timeout_add(30, self.move)
        extra = ["--all"] if MODE == "uninstall" and self.erase.get_active() else []
        work = Gio.Subprocess.new(["bash", SCRIPT, "--work", *extra], Gio.SubprocessFlags.STDOUT_PIPE)
        lines = Gio.DataInputStream.new(work.get_stdout_pipe())

        def read(stream, result):
            line, _ = stream.read_line_finish_utf8(result)
            if line is None:
                work.wait_async(None, ended)
                return
            if line.startswith("!"):
                self.problem = line[1:]
            elif line.isdigit():
                self.goal = int(line)
            stream.read_line_async(0, None, read)

        def ended(_, result):
            work.wait_finish(result)
            if work.get_successful():
                self.goal = 100
            else:
                self.working = False
                title, _, about = (self.problem or TEXT("W_FAILED")).partition("|")
                self.show(Words(sentence(title), 84), label(about, "about"), (TEXT("W_AGAIN"), self.start), off=True)
        lines.read_line_async(0, None, read)

    def move(self):
        """The bar goes smoothly to what the work says, and creeps on while a step lasts."""
        if not self.working:
            return False
        self.now = min(100, max(self.now + (self.goal - self.now) * .08, min(self.now + .12, self.goal + 22, 99)))
        if self.goal == 100 and self.now > 99.5:
            self.working = False
            self.done()
            return False
        self.fill()
        return True

    def fill(self):
        """The letters fill up while installing, and empty while uninstalling."""
        self.words.fill(self.now / 100 if MODE == "install" else 1 - self.now / 100)
        self.value.set_label(f"{int(self.now)}%")

    def done(self):
        action = (TEXT("W_GAME"), self.game) if TEXT("W_GAME") else (TEXT("W_CLOSE"), self.window.close)
        about = label(TEXT("W_WHERE") or "", "about")
        if TEXT("W_READY"):  # with the icon to look for
            tab = Gtk.CenterBox(center_widget=Icon(TAB, "#fff", 0, 26), valign=Gtk.Align.CENTER)
            tab.add_css_class("tab")
            lines = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, valign=Gtk.Align.CENTER)
            lines.append(label(TEXT("W_READY"), "strong"))
            lines.append(about)
            about = Gtk.Box(spacing=14)
            about.append(tab)
            about.append(lines)
        self.show(Words([TEXT("W_DONE") + "."], 110), about, action, off=MODE == "uninstall",
                  links=[one for one in LINKS if TEXT(one)])

    def remove(self):
        global leaving
        leaving = 3
        self.window.close()

    def game(self):
        Gio.Subprocess.new(["bash", SCRIPT, "--game"], Gio.SubprocessFlags.NONE)


leaving = 0
program = Gtk.Application(application_id="io.github.steam_pip.installer", flags=Gio.ApplicationFlags.NON_UNIQUE)
program.connect("activate", Window)
sys.exit(program.run([]) or leaving)
