// The music side of the panel: the list of services and, for the chosen one,
// its account, the shared mini player, and the search and library views.
// Every service looks the same; only its colour and icon change.
import { DialogButton, Focusable, PanelSection, PanelSectionRow } from "@decky/ui";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { SettingsStore } from "../settings/store.ts";
import type { MessageKey } from "../i18n/messages.ts";
import { useText } from "../i18n/useText.ts";
import { NavBackIcon, SpeakerIcon } from "../panel/icons.tsx";
import { fit, LIST_HEIGHT } from "../panel/fit.ts";
import { takeFocus } from "../panel/focus.ts";
import { onShown } from "../panel/shown.ts";
import {
  BackPill, CardFrame, CollectionGrid, MUSIC_SERVICES, Message, Pills, SearchBar, SectionTitle, SmartSpinner, SyncIcon, TrackRow, Waiting,
  musicService, type MusicService,
} from "./parts.tsx";
import { Player } from "./Player.tsx";
import { player, playTrack, type Collection, type MusicServiceId, type Track } from "./playback.ts";
import { answerCookies, openCookieNotice, youtubeCatalog } from "./youtube.ts";
import { spotifyCatalog } from "./spotify.ts";
import { applemusicCatalog } from "./applemusic.ts";
import { installChrome, useChrome } from "./chrome.ts";
import { connections, MEMORY_KEYS, SIGN_IN, type SignIn } from "./accounts.ts";
import { memory } from "./memory.ts";

type T = ReturnType<typeof useText>;

function useRemembered<V>(key: string, initial: V): [V, (value: V | ((previous: V) => V)) => void] {
  const [value, setValue] = useState<V>(() => (memory.has(key) ? memory.get(key) as V : initial));
  const set = (next: V | ((previous: V) => V)) => setValue((previous) => {
    const resolved = typeof next === "function" ? (next as (previous: V) => V)(previous) : next;
    memory.set(key, resolved);
    return resolved;
  });
  return [value, set];
}

export function MusicScreen({ settings }: { settings: SettingsStore }) {
  const t = useText(settings);
  const [chosen, choose] = useRemembered<MusicServiceId | null>("service", null);
  if (!chosen) return <ServicesMenu t={t} onSelect={choose} />;
  const service = musicService(chosen);
  return (
    <PanelSection>
      <div className={service.container} style={{ width: "100%", boxSizing: "border-box" }}>
        <BackButton t={t} onBack={() => choose(null)} />
        {service.id === "youtube" ? <ServiceMusic key="youtube" service={service} t={t} {...YOUTUBE} />
          : <ChromeMusic key={service.id} service={service} t={t} {...(service.id === "spotify" ? SPOTIFY : APPLE)} />}
      </div>
    </PanelSection>
  );
}

/** Spotify and Apple Music need Google Chrome: without it, the only thing to do here is install it. */
function ChromeMusic({ service, t, ...definition }: { service: MusicService; t: T } & Definition) {
  const chrome = useChrome();
  if (!chrome) return null;
  if (chrome.installed && chrome.busy !== "removing") return <ServiceMusic service={service} t={t} {...definition} />;
  const Icon = service.icon;
  const busy = chrome.busy !== "";
  const install = () => { if (!busy) void installChrome().catch(() => {}); };
  return (
    <div className="pip-applemusic-install-card pip-music-account" style={{ ...({ "--pip-account-accent": service.color, "--pip-account-tint": service.color + "20" } as object) }}>
      <div className="pip-music-account-inner">
        <div className="pip-music-account-identity">
          <div className="pip-music-account-avatar" style={{ color: service.color }}><Icon size={22} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="pip-music-account-name">Google Chrome</div>
            <div className="pip-music-account-state" style={{ whiteSpace: "normal" }}>{t(chrome.busy === "removing" ? "chrome.removing" : busy ? "chrome.installing" : "chrome.neededToPlay", { service: service.title })}</div>
          </div>
        </div>
        <Focusable className="pip-music-account-action" onActivate={install} onOKButton={install} {...({ onClick: install, role: "button", "aria-disabled": busy } as object)}
          style={{ display: "flex", flexDirection: "row", flexWrap: "nowrap", alignItems: "center", gap: 6, whiteSpace: "nowrap", flexShrink: 0 }}>
          {/* The words go under the name while it works: in the button they would cut "Google Chrome". */}
          {busy ? <SmartSpinner size={12} color="currentColor" /> : t("chrome.install")}
        </Focusable>
      </div>
      {chrome.problem === "installing" && !busy ? (
        <div role="status" style={{ padding: "0 12px 10px", fontSize: 12, color: "#ff6b81" }}>{t("chrome.installFailed")}</div>
      ) : null}
    </div>
  );
}

function BackButton({ t, onBack }: { t: T; onBack: () => void }) {
  return (
    <Focusable flow-children="row" style={{ display: "flex", alignItems: "center", width: "100%", marginBottom: 10, boxSizing: "border-box" }}>
      <DialogButton className="pip-nav-btn" onClick={onBack} onOKButton={onBack}
        style={{
          height: 32, minHeight: 32, padding: "0 12px", display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 8,
          background: "rgba(255, 255, 255, 0.06)", border: "1px solid rgba(255, 255, 255, 0.12)", boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.08)",
          color: "#ffffff", fontSize: 12, fontWeight: 600, cursor: "pointer", transition: "all 0.15s ease",
        }}>
        <NavBackIcon /><span>{t("music.back")}</span>
      </DialogButton>
    </Focusable>
  );
}

function ServicesMenu({ t, onSelect }: { t: T; onSelect: (id: MusicServiceId) => void }) {
  const state = useSyncExternalStore(player.subscribe, player.get);
  const active = state.service && state.track ? musicService(state.service) : null;
  const sounding = !!active && state.playing && !state.loading && !state.buffering;
  return (
    <PanelSection>
      <style>{`
        .pip-service-btn.pip-music-service-playing {
          border-color: rgba(255, 255, 255, 0.34) !important;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.34), inset 0 0 12px rgba(255, 255, 255, 0.04),
            0 0 12px rgba(255, 255, 255, 0.13), 0 3px 10px rgba(0, 0, 0, 0.20) !important;
        }
      `}</style>
      {active ? <div className={active.container} style={{ width: "100%", boxSizing: "border-box" }}><Player service={active} t={t} /></div> : null}
      {MUSIC_SERVICES.map((service) => {
        const playing = sounding && active?.id === service.id;
        const Icon = service.icon;
        return (
          <div key={service.id} style={{ marginBottom: fit(10, 4), marginTop: 0 }}>
            <PanelSectionRow>
              <DialogButton className={`pip-service-btn pip-service-${service.key}${playing ? " pip-music-service-playing" : ""}`}
                aria-label={service.title + (playing ? t("music.playingNow") : "")}
                onClick={() => onSelect(service.id)} onOKButton={() => onSelect(service.id)}
                style={{
                  background: `radial-gradient(130% 180% at 20% 0%, rgba(${service.rgb}, 0.22) 0%, transparent 70%)`,
                  border: "1px solid rgba(255, 255, 255, 0.13)", boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 3px 10px rgba(0, 0, 0, 0.20)",
                  borderRadius: 14, height: fit(42, 33), minHeight: 0, paddingTop: fit(10, 3), paddingBottom: fit(10, 3), color: "#ffffff", cursor: "pointer", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", transition: "all 0.25s ease",
                }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minWidth: 0, gap: 8 }}>
                  <Icon size={18} style={{ color: service.color, fontSize: 18, flexShrink: 0 }} />
                  <span style={{ fontSize: 13.5, fontWeight: 600, whiteSpace: "nowrap" }}>{service.title}</span>
                  {playing ? <span aria-hidden style={{ display: "inline-flex", flexShrink: 0 }}><SpeakerIcon size={13} style={{ color: "rgba(255,255,255,0.85)" }} /></span> : null}
                </div>
              </DialogButton>
            </PanelSectionRow>
          </div>
        );
      })}
    </PanelSection>
  );
}

// Account ----------------------------------------------------------------------

interface Account { signed_in: boolean; name?: string; avatar?: string }

function AccountCard({ service, account, connecting, t, onLogin }: { service: MusicService; account: Account | null; connecting: boolean; t: T; onLogin: () => void }) {
  const Icon = service.icon;
  const connected = !connecting && !!account?.signed_in;
  return (
    <div className="pip-profile-banner pip-music-account" style={{ ...({ "--pip-account-accent": service.color, "--pip-account-tint": service.color + "20" } as object) }}>
      <div className="pip-music-account-inner">
        <div className="pip-music-account-identity">
          <div className="pip-music-account-avatar" style={{ color: service.color }}>
            {connected && account?.avatar ? <img src={account.avatar} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              : <Icon size={22} style={{ fontSize: 22, color: service.color }} />}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="pip-music-account-name" title={(connected && account?.name) || service.title}>{(connected && account?.name) || service.title}</div>
            <div className="pip-music-account-state" role="status">{connected ? service.title : t(connecting ? "music.connecting" : "music.signedOut")}</div>
          </div>
        </div>
        {connected ? <span className="pip-music-account-connected">{t("music.connected")}</span>
          : connecting || account === null ? <span className="pip-music-account-action pip-music-account-checking" role="status"><SmartSpinner size={12} color="currentColor" /></span>
            : (
              <Focusable className="pip-music-account-action" onActivate={onLogin} onOKButton={onLogin} {...({ onClick: onLogin, role: "button" } as object)}>
                {t("music.signIn")}
              </Focusable>
            )}
      </div>
    </div>
  );
}

// One service's screen -----------------------------------------------------------

interface Catalog {
  status(): Promise<Account>;
  search(query: string): Promise<Results>;
  more(token: string): Promise<{ tracks: Track[]; more: string | null }>;
  library(): Promise<{ collections: Collection[] }>;
  featured(): Promise<{ collections: Collection[] }>;
  collection(id: string): Promise<{ tracks: Track[] }>;
}
interface Definition {
  /** Prefix of what the screen remembers while the menu is closed. */
  memoryKey: string;
  catalog: Catalog;
  /** Without an account nothing can be searched or played (Spotify). */
  needsAccount: boolean;
  /** What to say while it is needed, when it is not the usual text. */
  lockedText?: MessageKey;
  signIn: SignIn;
}

const YOUTUBE: Definition = { memoryKey: MEMORY_KEYS.youtube, catalog: youtubeCatalog, needsAccount: false, signIn: SIGN_IN.youtube };
const SPOTIFY: Definition = { memoryKey: MEMORY_KEYS.spotify, catalog: spotifyCatalog, needsAccount: true, signIn: SIGN_IN.spotify };
const APPLE: Definition = {
  memoryKey: MEMORY_KEYS.apple, catalog: applemusicCatalog, needsAccount: true, lockedText: "music.needsAppleAccount", signIn: SIGN_IN.apple,
};

/** Why a song did not play, when the service says it. */
const PLAY_ERRORS: Record<string, MessageKey> = { subscription: "music.needsSubscription", premium: "music.needsPremium", unavailable: "music.unavailable" };

interface Results { tracks: Track[]; more: string | null; albums: Collection[]; playlists: Collection[] }
interface Opened { collection: Collection; tracks: Track[] | null; error: boolean }

function ServiceMusic({ service, t, memoryKey, catalog, needsAccount, lockedText, signIn }: { service: MusicService; t: T } & Definition) {
  const state = useSyncExternalStore(player.subscribe, player.get);
  const root = useRef<HTMLDivElement>(null);
  const [account, setAccount] = useRemembered<Account | null>(`${memoryKey}.account`, null);
  const [tab, setTab] = useRemembered<"search" | "library">(`${memoryKey}.tab`, "search");
  const [query, setQuery] = useRemembered(`${memoryKey}.query`, "");
  const [searched, setSearched] = useRemembered(`${memoryKey}.searched`, "");
  const [kind, setKind] = useRemembered<"tracks" | "lists">(`${memoryKey}.kind`, "tracks");
  const [results, setResults] = useRemembered<Results | null>(`${memoryKey}.results`, null);
  const [searchOpened, setSearchOpened] = useRemembered<Opened | null>(`${memoryKey}.searchOpened`, null);
  const [libraryOpened, setLibraryOpened] = useRemembered<Opened | null>(`${memoryKey}.libraryOpened`, null);
  const [library, setLibrary] = useRemembered<Collection[] | null>(`${memoryKey}.library`, null);
  const [featured, setFeatured] = useRemembered<Collection[] | null>(`${memoryKey}.featured`, null);
  const [signInFailed, setSignInFailed] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [loadingFeatured, setLoadingFeatured] = useState(false);
  const [libraryError, setLibraryError] = useState(false);
  const searchTicket = useRef(0);
  const connecting = useSyncExternalStore(connections.subscribe, () => connections.has(service.id));
  // Once connected, the account is already known: no need to ask again.
  useEffect(() => { if (!connecting && memory.has(`${memoryKey}.account`)) setAccount(memory.get(`${memoryKey}.account`) as Account | null); }, [connecting]);

  const nameOf = (item: Collection) => (item.kind === "liked" && !item.name ? t("music.liked") : item.name);
  const checkAccount = () => { if (!connections.has(service.id)) catalog.status().then(setAccount, () => setAccount({ signed_in: false })); };
  // Something failed: perhaps the session is over, and then the screen says so instead of only failing.
  const recheck = () => { if (!connections.has(service.id)) catalog.status().then(setAccount, () => {}); };

  // The account is checked each time the screen appears.
  useEffect(() => {
    checkAccount();
    return root.current ? onShown(root.current, recheck) : undefined;
  }, []);

  const loadLibrary = (force = false) => {
    if (loadingLibrary || (!force && library)) return;
    setLoadingLibrary(true);
    setLibraryError(false);
    catalog.library().then((answer) => setLibrary(answer.collections), () => { setLibraryError(true); recheck(); }).finally(() => setLoadingLibrary(false));
  };
  const loadFeatured = () => {
    if (loadingFeatured || featured) return;
    setLoadingFeatured(true);
    catalog.featured().then((answer) => setFeatured(answer.collections.slice(0, 24)), () => setFeatured([])).finally(() => setLoadingFeatured(false));
  };
  const openLibrary = () => {
    setTab("library");
    if (account?.signed_in) loadLibrary();
    if (account?.signed_in || !needsAccount) loadFeatured();
  };
  useEffect(() => { if (tab === "library") openLibrary(); }, [account?.signed_in]);
  // Another account, without signing out here first: the lists on the screen are the last one's.
  useEffect(() => {
    if (!account?.signed_in || !account.name) return;
    const last = memory.get(`${memoryKey}.owner`);
    memory.set(`${memoryKey}.owner`, account.name);
    if (!last || last === account.name) return;
    setLibraryOpened(null);
    setLibrary(null);
    if (tab === "library") loadLibrary(true);
  }, [account?.signed_in, account?.name]);

  const search = (term: string) => {
    const text = term.trim();
    setQuery(term);
    const ticket = ++searchTicket.current;
    setSearchError(false);
    if (!text) { setResults(null); setSearched(""); setSearching(false); return; }
    setSearching(true);
    setSearched(text);
    catalog.search(text).then(
      (answer) => { if (ticket === searchTicket.current) setResults(answer); },
      () => { if (ticket === searchTicket.current) { setSearchError(true); recheck(); } },
    ).finally(() => { if (ticket === searchTicket.current) setSearching(false); });
  };
  const loadMore = () => {
    if (!results?.more || loadingMore) return;
    const token = results.more;
    setLoadingMore(true);
    catalog.more(token).then((answer) => setResults((previous) => previous && previous.more === token ? {
      ...previous, more: answer.more,
      tracks: [...previous.tracks, ...answer.tracks.filter((track) => !previous.tracks.some((known) => known.id === track.id))],
    } : previous), () => {}).finally(() => setLoadingMore(false));
  };

  const open = (collection: Collection, fromSearch: boolean) => {
    const set = fromSearch ? setSearchOpened : setLibraryOpened;
    set({ collection, tracks: null, error: false });
    catalog.collection(collection.id).then(
      (answer) => set((previous) => previous?.collection.id === collection.id ? { ...previous, tracks: answer.tracks } : previous),
      () => { set((previous) => previous?.collection.id === collection.id ? { ...previous, tracks: [], error: true } : previous); recheck(); },
    );
  };

  const play = (track: Track, queue: Track[]) => void playTrack(service.id, track, queue).then(() => { if (player.get().error) recheck(); });
  const rows = (tracks: Track[]) => tracks.map((track) => {
    const mine = state.service === service.id && state.track?.id === track.id;
    return (
      <TrackRow key={track.id} service={service} track={track} active={mine && !state.loading} playing={mine && state.playing}
        loading={mine && state.loading} loadingText={t("music.loadingAudio")} onPress={() => play(track, tracks)} />
    );
  });
  const list = (tracks: Track[], extra?: ReactNode) => (
    <div data-pip-scroll="area" style={{ maxHeight: LIST_HEIGHT, overflowY: "auto", paddingRight: 2, width: "100%", boxSizing: "border-box" }}>
      {rows(tracks)}{extra}
    </div>
  );

  const openedView = (opened: Opened, back: string, onBack: () => void, fromSearch: boolean) => {
    const Icon = service.icon;
    return (
      <div style={{ width: "100%", boxSizing: "border-box" }}>
        <BackPill label={back} onPress={onBack} />
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
          {opened.collection.cover
            ? <img src={opened.collection.cover} alt={nameOf(opened.collection)} style={{ width: 56, height: 56, borderRadius: 8, objectFit: "cover", boxShadow: "0 4px 12px rgba(0,0,0,0.5)" }} />
            : <Icon size={36} style={{ color: service.color }} />}
          <div style={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
            <div style={{ color: "#ffffff", fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nameOf(opened.collection)}</div>
            <div style={{ color: "#94a3b8", fontSize: 11, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{opened.collection.description || service.title}</div>
          </div>
        </div>
        {opened.tracks === null ? <Waiting color={service.color} label={t("music.loadingSongs")} />
          : opened.tracks.length ? list(opened.tracks)
            : (
              <Message>
                {opened.error ? t("music.listFailed") : t("music.emptyList")}
                {opened.error ? <RetryButton service={service} t={t} onPress={() => open(opened.collection, fromSearch)} /> : null}
              </Message>
            )}
      </div>
    );
  };

  const searchView = () => (
    <div style={{ width: "100%", boxSizing: "border-box" }}>
      <SearchBar value={query} placeholder={t("music.search")} onChange={setQuery} onSearch={search} />
      {searched || searching ? (
        <Pills value={kind} color={service.color} onSelect={setKind} gap={10} marginTop={4} marginBottom={14} fontSize={13}
          options={[{ id: "tracks", label: t("music.songs") }, { id: "lists", label: t("music.lists") }]} />
      ) : null}
      {searching ? <Waiting color={service.color} label={t("music.searching", { service: service.title })} padding="32px 20px" />
        : searchError ? (
          <div style={{ textAlign: "center", color: "#e0e6ed", padding: 16, fontSize: 12 }}>
            <div style={{ marginBottom: 12, color: "#f87171" }}>{t("music.searchFailed", { service: service.title })}</div>
            <RetryButton service={service} t={t} onPress={() => search(query)} solid />
          </div>
        ) : !results ? null
          : kind === "tracks" ? (
            results.tracks.length ? list(results.tracks, results.more ? (
              <Focusable className="pip-music-btn" onActivate={loadMore} onOKButton={loadMore} {...({ onClick: loadMore } as object)}
                style={{
                  width: "100%", height: 38, minHeight: 38, marginTop: 10, marginBottom: 10, padding: "0 18px", background: `rgba(${service.rgb}, 0.12)`,
                  border: `1px solid rgba(${service.rgb}, 0.35)`, color: service.text, fontWeight: 600, fontSize: 12, borderRadius: 20, cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 10, boxSizing: "border-box", transition: "all 0.15s ease",
                }}>
                {loadingMore ? <><SmartSpinner size={26} color={service.color} /><span style={{ color: "#ffffff", fontWeight: 600 }}>{t("music.loadingSongs")}</span></>
                  : <span>{t("music.loadMore")}</span>}
              </Focusable>
            ) : null) : <Message>{t("music.noSongsFor", { query: searched })}</Message>
          ) : results.albums.length || results.playlists.length ? (
            <div data-pip-scroll="area" style={{ maxHeight: LIST_HEIGHT, overflowY: "auto", paddingRight: 2, width: "100%", boxSizing: "border-box" }}>
              {results.albums.length ? <><SectionTitle service={service} label={t("music.albums")} dot />
                <CollectionGrid service={service} items={results.albums} nameOf={nameOf} onOpen={(item) => open(item, true)} /></> : null}
              {results.albums.length && results.playlists.length ? <div style={{ height: 1, background: "rgba(255, 255, 255, 0.08)", margin: "14px 0 12px 0", width: "100%" }} /> : null}
              {results.playlists.length ? <><SectionTitle service={service} label={t("music.playlists")} dot marginTop={results.albums.length ? 4 : 2} />
                <CollectionGrid service={service} items={results.playlists} nameOf={nameOf} onOpen={(item) => open(item, true)} /></> : null}
            </div>
          ) : <Message>{t("music.noListsFor", { query: searched })}</Message>}
    </div>
  );

  const libraryView = () => (
    <div style={{ width: "100%", boxSizing: "border-box" }}>
      {account?.signed_in ? (
        <div style={{ marginBottom: 18 }}>
          <LibraryHeader service={service} t={t} loading={loadingLibrary} onRefresh={() => loadLibrary(true)} />
          {loadingLibrary && !library?.length ? <Waiting color={service.color} label={t("music.loadingLibrary")} />
            : library?.length ? <CollectionGrid service={service} items={library} nameOf={nameOf} onOpen={(item) => open(item, false)} />
              : <Message>{libraryError ? t("music.libraryFailed") : t("music.emptyLibrary")}</Message>}
        </div>
      ) : null}
      <div>
        <SectionTitle service={service} label={t("music.featured")} />
        {loadingFeatured || !featured ? <Waiting color={service.color} label={t("music.loadingFeatured", { service: service.title })} padding="36px 10px" />
          : featured.length ? <CollectionGrid service={service} items={featured} nameOf={nameOf} onOpen={(item) => open(item, false)} />
            : <Message>{t("music.noFeatured")}</Message>}
      </div>
    </div>
  );

  const locked = needsAccount && (connecting || !account?.signed_in);
  const login = () => {
    setSignInFailed(false);
    signIn(() => {}, () => { setAccount({ signed_in: false }); setSignInFailed(true); });
  };

  return (
    <div ref={root} style={{ width: "100%", boxSizing: "border-box" }}>
      <AccountCard service={service} account={account} connecting={connecting} t={t} onLogin={login} />
      {signInFailed && !connecting && !account?.signed_in ? (
        <div role="alert" style={{ color: "#ff6b81", fontSize: 11, margin: "0 0 10px", textAlign: "center" }}>{t("settings.signInFailed")}</div>
      ) : null}
      <Player service={service} t={t} />
      {state.service === service.id && state.error === "consent" ? <CookieNotice t={t} /> : state.service === service.id && state.error ? (
        <div role="alert" style={{ color: "#ff6b81", fontSize: 11, margin: "0 0 10px", textAlign: "center" }}>{t(PLAY_ERRORS[state.error] ?? "music.playFailed", { service: service.title })}</div>
      ) : null}
      <Pills value={tab} color={service.color} onSelect={(next) => (next === "library" ? openLibrary() : setTab(next))}
        options={[{ id: "search", label: t("music.songs") }, { id: "library", label: t("music.library") }]} />
      <CardFrame rgb={service.rgb}>
        {locked ? (connecting || account === null ? <Waiting color={service.color} label={t(connecting ? "music.connecting" : "music.checkingAccount")} /> : <Message>{t(lockedText ?? "music.needsAccount", { service: service.title })}</Message>)
          : tab === "search"
          ? searchOpened ? openedView(searchOpened, t("music.backToSearch"), () => setSearchOpened(null), true) : searchView()
          : libraryOpened ? openedView(libraryOpened, t("music.backToLibrary"), () => setLibraryOpened(null), false) : libraryView()}
      </CardFrame>
    </div>
  );
}

/** Google's cookie notice, answered here: both answers let the music play. */
function CookieNotice({ t }: { t: T }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { root.current?.scrollIntoView({ block: "nearest" }); }, []);
  const answer = (accept: boolean) => {
    // This notice goes away: the gamepad stays on the player.
    takeFocus(root.current?.ownerDocument.querySelector<HTMLElement>(".pip-miniplayer-card .pip-music-hero-play-btn"));
    answerCookies(accept);
  };
  const button = (label: MessageKey, press: () => void, className = "pip-cookies-btn") => (
    <Focusable className={className} onActivate={press} onOKButton={press} {...({ onClick: press, role: "button" } as object)}>{t(label)}</Focusable>
  );
  return (
    <div ref={root} className="pip-cookies" role="alert">
      <div className="pip-cookies-title">{t("music.cookies")}</div>
      <div className="pip-cookies-text">{t("music.cookiesText")}</div>
      <Focusable className="pip-cookies-answers" flow-children="row">
        {button("music.cookiesReject", () => answer(false))}
        {button("music.cookiesAccept", () => answer(true))}
      </Focusable>
      {button("music.cookiesMore", openCookieNotice, "pip-cookies-more")}
    </div>
  );
}

function RetryButton({ service, t, onPress, solid = false }: { service: MusicService; t: T; onPress: () => void; solid?: boolean }) {
  if (!solid) {
    return (
      <div style={{ display: "flex", justifyContent: "center", marginTop: 10 }}>
        <Focusable className="pip-music-account-action" onActivate={onPress} onOKButton={onPress} {...({ onClick: onPress } as object)}
          style={{ ...({ "--pip-account-accent": service.color, "--pip-account-tint": service.color + "20" } as object), display: "inline-flex", borderRadius: 13, padding: "7px 10px", background: `linear-gradient(150deg, ${service.color}, ${service.color}20)`, border: "1px solid rgba(255,255,255,.3)", color: "white", fontSize: 11, fontWeight: 700 }}>
          {t("music.retry")}
        </Focusable>
      </div>
    );
  }
  return (
    <Focusable className="pip-music-btn" onActivate={onPress} onOKButton={onPress} {...({ onClick: onPress } as object)}
      style={{ height: 32, padding: "0 14px", background: service.color, color: "#ffffff", fontWeight: 700, fontSize: 12, borderRadius: 6, cursor: "pointer", border: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
      {t("music.retry")}
    </Focusable>
  );
}

function LibraryHeader({ service, t, loading, onRefresh }: { service: MusicService; t: T; loading: boolean; onRefresh: () => void }) {
  const Icon = service.icon;
  const press = () => { if (!loading) onRefresh(); };
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12, width: "100%", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, color: "#ffffff", fontSize: 13, fontWeight: 700 }}>
        <Icon size={18} style={{ color: service.color }} /><span>{t("music.library")}</span>
      </div>
      <Focusable className="pip-nav-btn" onActivate={press} onOKButton={press} {...({ onClick: press, "aria-busy": loading, "aria-disabled": loading } as object)}
        style={{
          height: 24, padding: "0 8px", borderRadius: 8, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, flexShrink: 0,
          background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: loading ? service.color : "#cbd5e1",
          fontSize: 10, fontWeight: 600, cursor: loading ? "default" : "pointer",
        }}>
        <SyncIcon spinning={loading} size={12} />
        <span style={{ whiteSpace: "nowrap" }}>{loading ? t("music.refreshing") : t("music.refresh")}</span>
      </Focusable>
    </div>
  );
}
