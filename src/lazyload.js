// jumpstart-3d: code that loads on first use (the big makers, the sketch shapes): one shared import, and a failed load that can be tried again.
//   const load = lazyModule(() => import("./trophy.js"));   the import must be written out like this, so that build.mjs makes a file of it
//   await load()                                            the module; an error's message is plain words, without a full stop at the end
// A browser may remember a failed import for as long as the page is open: the same address then fails again without asking the server
// (whatwg/html issue 6768). So every new try asks for the file under a new address (?r=1, ?r=2): to the browser that is another module, to the
// server and to the service worker (sw.js leaves the query out) the same file. The address is read from the import itself, because the
// build puts the file's final name there. The single file has no such address, and nothing there to download.
const IMPORT = /\bimport\(\s*["'`](\.\/[^"'`?]+\.js)["'`]\s*\)/;

export function lazyModule(load) {
  const file = IMPORT.exec(String(load))?.[1];
  const url = file && new URL(file, import.meta.url).href;
  let tries = 0, pending = null;
  const get = () => (url && tries ? import(url + "?r=" + tries) : load());
  // after a failure: can the server be reached, and does it still have the file?
  const ask = () => fetch(url, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => r.status, () => 0);
  async function run() {
    try { return await get(); }
    catch (e) {
      tries++;
      if (!url) throw e;
      const status = await ask();
      if (!status) throw new Error("it needs a connection the first time. Check the connection and try again", { cause: e });
      if (status === 404 || status === 410) throw new Error("a newer version is out. Save your design, then reload the page", { cause: e });
      // the connection is back: once more at once. A piece the file shares with others may be what failed, and that one only a reload gets again
      try { return await get(); }
      catch (again) { tries++; throw new Error("it did not load. Save your design, then reload the page", { cause: again }); }
    }
  }
  return () => (pending ??= run().catch((e) => { pending = null; throw e; }));
}
