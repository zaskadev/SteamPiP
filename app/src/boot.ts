// Steam PiP without Decky: first script. Finds Steam's own modules and React,
// and opens the line with loader.py. Nothing here comes from Decky Loader.
import * as system from "../../node_modules/@decky/ui/dist/module-system.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
const w = window as any;

async function boot() {
  w.__steamPip?.stop?.();
  const waiting = new Map<number, { yes: (v: any) => void; no: (e: Error) => void }>();
  const objects = new Map<number, any>();
  const scopes = new Map<number, (scope: any) => void>();
  const listeners = new Map<string, Set<(...args: any[]) => void>>();
  let ids = 0;
  const send = (message: object) => w.__steamPipSend(JSON.stringify(message));
  const line = {
    system, objects, listeners, stop: null as null | (() => void),
    call: (method: string, args: any[]) => new Promise((yes, no) => {
      const id = ++ids;
      waiting.set(id, { yes, no });
      send({ id, method, args });
    }),
    reply(id: number, value: any, error?: string) {
      const one = waiting.get(id);
      waiting.delete(id);
      if (error) one?.no(new Error(error)); else one?.yes(value);
    },
    event(name: string, args: any[]) {
      for (const listener of [...(listeners.get(name) ?? [])]) {
        try { listener(...args); } catch (error) { console.error("[Steam PiP]", name, error); }
      }
    },
    scope(id: number, scope: any) { objects.delete(id); scopes.get(id)?.(scope ?? undefined); scopes.delete(id); },
  };
  w.__steamPip = line;
  const ready = () => w.App?.BFinishedInitBeforeLogin?.() ?? w.App?.BFinishedInitStageOne?.() ?? false;
  for (let i = 0; i < 600 && !ready(); i++) await new Promise((r) => setTimeout(r, 100));
  await system.initModules((object: any) => new Promise((yes) => {
    const id = ++ids;
    objects.set(id, object);
    scopes.set(id, yes);
    send({ scope: id });
  }));
  const { findModule } = system as any;
  w.__steamPipReact = findModule((m: any) => m.useLayoutEffect && m.PureComponent);
  w.__steamPipDom = findModule((m: any) => m.createPortal && m.flushSync);
  const jsx = findModule((m: any) => m.jsx && m.jsxs) ?? findModule((m: any) => m.jsx && Object.keys(m).length === 1);
  w.__steamPipJsx = jsx?.jsxs ? jsx : { jsx: jsx.jsx, jsxs: jsx.jsx, Fragment: w.__steamPipReact.Fragment };
  return { modules: system.modules.size, scopes: system.moduleScopes.size, react: w.__steamPipReact?.version, dom: w.__steamPipDom?.version, jsx: !!w.__steamPipJsx?.jsx };
}
w.__steamPipBoot = boot;
