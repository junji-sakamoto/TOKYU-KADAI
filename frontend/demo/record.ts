// 機能の紹介の動画を撮る(npm run demo:record)。機能ごとに1本、全部で12本の MP4 と GIF を docs/demo/ に作る。
// Docker と ffmpeg が要る。一部だけ撮り直すときは、番号を書く：npm run demo:record -- 03 05
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { type Browser, chromium, type Page } from "@playwright/test";
import { SCENES, type Scene, type Who } from "./scenes.ts";
import { BASE_URL, openStage, PASSWORD } from "./stage.ts";

const run = promisify(execFile);
const WORK_DIR = fileURLToPath(new URL("../dist-demo/", import.meta.url));
const OUT_DIR = fileURLToPath(new URL("../../docs/demo/", import.meta.url));

/** 動画の大きさ。下の 96px がテロップの帯(RaiseChat と同じ) */
const WIDTH = 1280;
const SCREEN = 800;
const HEIGHT = 896;
/** 画面の大きさ。2人のときは、パソコンの配置のまま並べるため、大きめに映して縮める */
const VIEWPORT = { one: { width: 1280, height: 800 }, two: { width: 800, height: 1000 }, phone: { width: 375, height: 800 } };

type Caption = { at: number; text: string };
type Take = { scene: Scene; files: string[]; captions: Caption[]; seconds: number };

async function openPage(browser: Browser, scene: Scene, who: Who, path: string): Promise<Page> {
  const context = await browser.newContext({
    baseURL: BASE_URL,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    viewport: VIEWPORT[scene.layout],
  });
  if (who) {
    const response = await context.request.post("/api/auth/login", {
      headers: { Origin: BASE_URL },
      data: { email: `demo-${who}@example.com`, password: PASSWORD },
    });
    if (!response.ok()) throw new Error(`ログインできませんでした(${response.status()})`);
  }
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(path);
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  await page.waitForLoadState("networkidle");
  return page;
}

/** 1つの場面を撮る */
async function shoot(browser: Browser, scene: Scene): Promise<Take> {
  const pages: Page[] = [];
  for (const { who, path } of scene.screens) pages.push(await openPage(browser, scene, who, path));
  const files = pages.map((_, i) => `${scene.id}-${i}.webm`);
  const captions: Caption[] = [];
  try {
    await Promise.all(
      pages.map(async (page, i) => {
        await page.screencast.showActions({
          cursor: "pointer",
          duration: 500,
          style: { title: "display: none", highlight: "outline: 3px solid #f59e0b; border-radius: 6px" },
        });
        await page.screencast.start({ path: join(WORK_DIR, files[i]), size: VIEWPORT[scene.layout], quality: 95 });
      }),
    );
    const startedAt = Date.now();
    await scene.play(
      async (text) => {
        // 前のテロップを、短くても2.5秒は出しておく
        const last = captions.at(-1);
        if (last) await new Promise((resolve) => setTimeout(resolve, Math.max(0, last.at * 1000 + 2500 - (Date.now() - startedAt))));
        captions.push({ at: (Date.now() - startedAt) / 1000, text });
        await new Promise((resolve) => setTimeout(resolve, 1300));
      },
      pages[0],
      pages[1],
    );
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const seconds = (Date.now() - startedAt) / 1000;
    await Promise.all(pages.map((page) => page.screencast.stop()));
    return { scene, files, captions, seconds };
  } catch (error) {
    await Promise.all(pages.map((page, i) => page.screenshot({ path: join(WORK_DIR, `${scene.id}-error-${i}.png`) })));
    throw error;
  } finally {
    await Promise.all(pages.map((page) => page.context().close()));
  }
}

/** 字幕のファイル(ASS)。帯の1行目に場面の名前、2行目にテロップ */
function subtitles({ scene, captions, seconds }: Take): string {
  const time = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${(s % 60).toFixed(2).padStart(5, "0")}`;
  const style = (name: string, size: number, color: string, bottom: number) =>
    `Style: ${name},BIZ UDGothic,${size},${color},${color},&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,2,20,20,${bottom},128`;
  const line = (from: number, to: number, name: string, text: string) => `Dialogue: 0,${time(from)},${time(to)},${name},,0,0,0,,${text}`;
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${WIDTH}`,
    `PlayResY: ${HEIGHT}`,
    "[V4+ Styles]",
    "Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding",
    style("Title", 20, "&H00E1D5CB", 64),
    style("Caption", 36, "&H00FFFFFF", 16),
    "[Events]",
    "Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text",
    line(0, seconds + 5, "Title", `${Number(scene.id.slice(0, 2))}. ${scene.title}`),
    ...captions.map((c, i) => line(i === 0 ? 0 : c.at, captions[i + 1]?.at ?? seconds + 5, "Caption", c.text)),
  ].join("\n");
}

const ffmpeg = (args: string[]) => run("ffmpeg", ["-y", "-loglevel", "error", ...args], { cwd: WORK_DIR });

/** テロップを付けて、MP4 と GIF にする */
async function encode(take: Take): Promise<void> {
  const { scene, files } = take;
  await writeFile(join(WORK_DIR, `${scene.id}.ass`), subtitles(take));
  const band = `pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:0:color=0x1e293b,subtitles=${scene.id}.ass,fps=25,format=yuv420p`;
  const filter = {
    one: `[0:v]${band}`,
    two: `[0:v]scale=638:${SCREEN}[l];[1:v]scale=638:${SCREEN}[r0];[r0]pad=642:${SCREEN}:4:0:color=0x1e293b[r];[l][r]hstack,${band}`,
    phone: `[0:v]${band}`,
  }[scene.layout];
  const mp4 = join(OUT_DIR, `${scene.id}.mp4`);
  await ffmpeg([...files.flatMap((file) => ["-i", file]), "-filter_complex", filter, "-c:v", "libx264", "-crf", "24", "-preset", "medium", "-movflags", "+faststart", mp4]);
  await ffmpeg([
    "-i", mp4, "-filter_complex",
    "fps=8,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle",
    join(OUT_DIR, `${scene.id}.gif`),
  ]);
}

async function main(): Promise<void> {
  const wanted = process.argv.slice(2);
  const scenes = SCENES.filter((s) => wanted.length === 0 || wanted.includes(s.id.slice(0, 2)));
  if (scenes.length === 0) throw new Error("その番号の場面はありません(01〜12)");
  await mkdir(WORK_DIR, { recursive: true });
  await mkdir(OUT_DIR, { recursive: true });

  const stage = await openStage();
  const failed: string[] = [];
  const takes: Take[] = [];
  try {
    const browser = await chromium.launch();
    for (const scene of scenes) {
      try {
        stage.reset();
        const take = await shoot(browser, scene);
        takes.push(take);
        console.log(`${scene.id} ${scene.title}(${take.seconds.toFixed(0)}秒)`);
      } catch (error) {
        // 1つ失敗しても、残りは撮る
        failed.push(scene.id);
        console.error(`${scene.id} を撮れませんでした：${(error as Error).message}`);
      }
    }
    await browser.close();
  } finally {
    await stage.close();
  }

  // 書き出しは、撮り終えてからまとめて行う(撮影中に重い処理をすると、動きがぎこちなくなるため)。2本ずつ進める
  const queue = [...takes];
  await Promise.all(
    [1, 2].map(async () => {
      for (let take = queue.shift(); take; take = queue.shift()) await encode(take);
    }),
  );
  if (failed.length > 0) throw new Error(`撮れなかった場面：${failed.join("、")}`);
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
