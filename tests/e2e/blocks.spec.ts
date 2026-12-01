import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

type RecordData = Record<string, unknown>;

test("paste is normalized and callouts retain supported HTML at mobile widths", async ({
  page,
}, testInfo) => {
  const { writes } = await builder(page);
  const editor = page.getByRole("textbox", { name: "Content", exact: true });
  await editor.click();
  await editor.evaluate((element) => {
    const data = new DataTransfer();
    data.setData(
      "text/html",
      '<h3>Study &amp; learn</h3><p><span style="font-weight:700">Bold</span> <em>italic</em> <u>underline</u> <s>strike</s> <code>x&lt;5</code></p><ul><li>One</li><li>Two</li></ul><ol><li>Three</li></ol><blockquote>A quote</blockquote><p><a href="https://example.org/">Useful link</a></p><img src=x onerror="window.unsafePaste=true"><a href="javascript:alert(1)">Unsafe link</a>',
    );
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(editor.locator("h3")).toHaveText("Study & learn");
  await expect(editor.locator("p strong")).toHaveText("Bold");
  await expect(editor.locator("ul li")).toHaveCount(2);
  await expect(
    editor.locator("img,script,iframe,a[href^='javascript:']"),
  ).toHaveCount(0);
  for (const type of ["plain", "remember", "simply_put", "important"]) {
    await page.getByLabel("Text type", { exact: true }).selectOption(type);
    const preview = page.locator(".lesson-html");
    await expect(preview.locator("ul")).toHaveCSS("list-style-type", "disc");
    await expect(preview.locator("ol")).toHaveCSS("list-style-type", "decimal");
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await expect
      .poll(() => writes.length)
      .toBe(["plain", "remember", "simply_put", "important"].indexOf(type) + 1);
    expect(writes.at(-1)?.content).not.toMatch(
      /onerror|javascript:|<img|font-weight:700.*span/,
    );
  }
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 812 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page
      .locator(".block-form")
      .screenshot({ path: testInfo.outputPath(`rich-paste-${width}.png`) });
  }
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page
    .getByRole("button", { name: "Clear formatting", exact: true })
    .click();
  await expect(
    editor.locator("strong,em,u,s,code,h3,ul,ol,blockquote,a"),
  ).toHaveCount(0);
});

test("rich lesson formatting stays local, saves, reopens and converts explicitly", async ({
  page,
}, testInfo) => {
  const { writes } = await builder(page, {
    id: 40,
    content_type: "text",
    text_type: "plain",
    content: "Hello learning",
  });
  const editor = page.getByRole("textbox", { name: "Content", exact: true });
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page
    .getByRole("button", { name: "Bold (Ctrl/Cmd+B)", exact: true })
    .click();
  await expect(editor.locator("strong")).toHaveText("Hello learning");
  await page.getByLabel("Paragraph style").selectOption("2");
  await page.getByRole("button", { name: "Align center", exact: true }).click();
  expect(writes).toHaveLength(0);
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].content).toContain("font-size:1.5em");
  expect(writes[0].content).toContain("text-align:center");
  await page.reload();
  for (const name of ["Module", "Lesson", "Mini lesson"])
    await page
      .getByRole("button", { name: `Expand ${name}`, exact: true })
      .click();
  await page.getByRole("button", { name: "text block", exact: true }).click();
  await expect(editor.locator("h2 strong")).toHaveText("Hello learning");
  await page.getByLabel("Text type", { exact: true }).selectOption("formula");
  await expect(
    page.getByRole("dialog", { name: "Convert formatted content?" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Keep rich text", exact: true })
    .click();
  await expect(editor.locator("h2 strong")).toHaveText("Hello learning");
  await page.getByLabel("Text type", { exact: true }).selectOption("prompt");
  await page
    .getByRole("button", { name: "Convert to literal text", exact: true })
    .click();
  await expect(page.getByLabel("Prompt text", { exact: true })).toHaveValue(
    "Hello learning",
  );
  await expect(
    page.getByRole("group", { name: "Text formatting" }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Restore formatted draft", exact: true })
    .click();
  await expect(editor.locator("h2 strong")).toHaveText("Hello learning");
  await page.setViewportSize({ width: 375, height: 812 });
  await page
    .locator(".block-form")
    .screenshot({ path: testInfo.outputPath("rich-editor-mobile.png") });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const result = await new AxeBuilder({ page })
    .include(".block-form")
    .analyze();
  expect(
    result.violations.filter((v) =>
      ["critical", "serious"].includes(v.impact || ""),
    ),
  ).toEqual([]);
});
async function builder(
  page: Page,
  block?: RecordData,
  extra: RecordData[] = [],
  treeOverrides: Record<string, unknown> = {},
) {
  let records = block ? [block, ...extra] : extra;
  await page.addInitScript(() => {
    sessionStorage.setItem("univybe.token", "fixture-token");
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          (window as unknown as { copied: string }).copied = text;
        },
      },
      configurable: true,
    });
  });
  const user = {
    id: "creator",
    email: "creator@example.test",
    firstname: "Amina",
    lastname: "Tutor",
    phone: "+23276123456",
    qualification: "Degree",
    status: "approved",
    role: { name: "tutor" },
  };
  const tree: Record<string, unknown> = {
    "courses/1": {
      course: {
        id: 1,
        title: "AI study skills",
        description: "Learn with tools",
        status: "draft",
      },
    },
    "courses/1/modules": { modules: [{ id: 10, title: "Module" }] },
    "modules/10/lessons": { lessons: [{ id: 20, title: "Lesson" }] },
    "lessons/20/mini-lessons": {
      mini_lessons: [{ id: 30, title: "Mini lesson" }],
    },
    "courses/1/resources": { resources: [] },
    "lessons/20/quizzes": { quizzes: [] },
    ...treeOverrides,
  };
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace(
      "/api/v1/",
      "",
    );
    const data =
      path.endsWith("auth/profile") || path.endsWith("/check")
        ? { user }
        : path === "tutor/mini-lessons/30/blocks"
          ? { blocks: records }
          : path.startsWith("tutor/")
            ? tree[path.slice(6)] || []
            : [];
    return route.fulfill({
      json: {
        success: true,
        data,
        meta: { total: 0, current_page: 1, last_page: 1 },
      },
    });
  });
  const writes: RecordData[] = [];
  await page.route("**/api/v1/tutor/content/mini-lesson-blocks**", (route) => {
    const body = route.request().postDataJSON();
    writes.push(body);
    const saved = { ...records[0], ...body, id: 40 };
    if (saved.content_type === "audio")
      saved.media_metadata = {
        ...(records[0]?.media_metadata as RecordData),
        ...(body.media_metadata as RecordData),
      };
    records = [saved];
    return route.fulfill({
      status: route.request().method() === "POST" ? 201 : 200,
      json: { success: true, data: { block: saved } },
    });
  });
  await page.goto("/courses/1");
  for (const name of ["Module", "Lesson", "Mini lesson"])
    await page
      .getByRole("button", { name: `Expand ${name}`, exact: true })
      .click();
  if (block)
    await page
      .getByRole("button", {
        name:
          block.content_type === "button"
            ? String((block.media_metadata as RecordData).label)
            : block.content_type === "audio" &&
                (block.media_metadata as RecordData)?.title
              ? String((block.media_metadata as RecordData).title)
              : block.title
                ? String(block.title)
                : block.text_type === "prompt"
                  ? "Prompt block"
                  : block.text_type === "link"
                    ? "Link block"
                    : "text block",
        exact: true,
      })
      .click();
  else
    await page
      .locator(".outline-group-head")
      .filter({
        has: page.locator("strong", { hasText: /^Content blocks$/ }),
      })
      .getByRole("button", { name: "Add content block", exact: true })
      .click();
  return { writes, records: () => records };
}

test("audio creation uploads private bytes and registers only the token and title", async ({
  page,
}) => {
  const { writes } = await builder(page);
  let uploadHeaders: Record<string, string> = {};
  let uploadAttempts = 0;
  await page.route(
    "**/api/v1/tutor/content/mini-lesson-blocks/audio-uploads",
    (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            method: "PUT",
            upload_url: "https://audio.example.test/upload",
            upload_token: "audio-token",
            headers: { "Content-Type": "audio/wav" },
            max_size_bytes: 125829120,
            max_duration_seconds: 600,
          },
        },
      }),
  );
  await page.route("https://audio.example.test/upload", (route) => {
    if (++uploadAttempts === 1) return route.abort("failed");
    uploadHeaders = route.request().headers();
    return route.fulfill({ status: 200, body: "" });
  });
  await page
    .getByLabel("Content type *", { exact: true })
    .selectOption("audio");
  await page
    .getByLabel("Audio title", { exact: true })
    .fill("Introduction recording");
  await page.getByLabel("Audio file", { exact: true }).setInputFiles({
    name: "note.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from("fixture bytes"),
  });
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save changes", exact: true }),
  ).toBeEnabled();
  expect(writes).toHaveLength(0);
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({
    content_type: "audio",
    upload_token: "audio-token",
    media_metadata: { title: "Introduction recording" },
    mini_lesson_id: 30,
  });
  expect(writes[0]).not.toHaveProperty("media_url");
  expect(uploadHeaders.authorization).toBeUndefined();
  expect(uploadHeaders["content-type"]).toBe("audio/wav");
});
test("audio title editing preserves metadata and failed replacement keeps the existing player", async ({
  page,
}) => {
  const { writes } = await builder(page, {
    id: 40,
    title: "Voice note",
    content_type: "audio",
    media_url: null,
    media_metadata: {
      title: "Original recording",
      duration_seconds: 40,
      format: "wav",
      size_bytes: 100,
    },
    audio_file: { version: 1 },
  });
  await expect(
    page.getByLabel("Content type *", { exact: true }),
  ).toBeDisabled();
  await page
    .getByLabel("Audio title", { exact: true })
    .fill("Renamed recording");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).not.toHaveProperty("content_type");
  expect(writes[0]).not.toHaveProperty("media_url");
  expect(writes[0].media_metadata).toEqual({ title: "Renamed recording" });
  await page.route(
    "**/api/v1/tutor/content/mini-lesson-blocks/audio-uploads",
    (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            method: "PUT",
            upload_url: "https://audio.example.test/upload",
            upload_token: "replace-token",
            headers: { "Content-Type": "audio/wav" },
            max_size_bytes: 125829120,
          },
        },
      }),
  );
  await page.route("https://audio.example.test/upload", (route) =>
    route.fulfill({ status: 200, body: "" }),
  );
  await page.route(
    "**/api/v1/tutor/content/mini-lesson-blocks/40/audio",
    (route) =>
      route.fulfill({
        status: 422,
        json: {
          success: false,
          error: {
            code: "AUDIO_DURATION_TOO_LONG",
            message: "Recording exceeds ten minutes.",
          },
        },
      }),
  );
  await page.getByLabel("Audio file", { exact: true }).setInputFiles({
    name: "long.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from("fixture bytes"),
  });
  await page
    .getByRole("button", { name: "Replace recording", exact: true })
    .click();
  await expect(page.getByText("Recording exceeds ten minutes.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Play audio", exact: true }),
  ).toBeEnabled();
});

test("outline arrows track expansion and the edited branch stays highlighted", async ({
  page,
}) => {
  await builder(
    page,
    {
      id: 40,
      title: "Intro block",
      content_type: "text",
      text_type: "plain",
      content: "Course introduction",
    },
    [],
    {
      "courses/1/modules": {
        modules: [
          { id: 10, title: "Module" },
          { id: 11, title: "Other module" },
        ],
      },
      "modules/11/lessons": { lessons: [] },
    },
  );
  const outline = page.getByRole("complementary", {
    name: "Scrollable course outline",
  });
  const currentBlock = outline.getByRole("button", {
    name: "Intro block",
    exact: true,
  });
  await expect(currentBlock).toHaveAttribute("aria-current", "true");
  await expect(outline.locator(".outline-active-branch")).toHaveCount(3);
  const moduleToggle = outline.getByRole("button", {
    name: "Collapse Module",
    exact: true,
  });
  await expect(moduleToggle).toHaveAttribute("aria-expanded", "true");
  await expect(moduleToggle.locator("svg")).toHaveCSS(
    "transform",
    "matrix(0, 1, -1, 0, 0, 0)",
  );
  await moduleToggle.click();
  const closedModule = outline.getByRole("button", {
    name: "Expand Module",
    exact: true,
  });
  await expect(closedModule).toHaveAttribute("aria-expanded", "false");
  await expect(closedModule.locator("svg")).toHaveCSS("transform", "none");
  // The branch remains identifiable even when its selected descendant is hidden.
  await expect(closedModule.locator("..").locator("..")).toHaveClass(
    /outline-active-branch/,
  );
  await closedModule.click();
  await expect(
    outline.getByRole("button", { name: "Collapse Lesson", exact: true }),
  ).toBeVisible();
  await expect(
    outline.getByRole("button", { name: "Collapse Mini lesson", exact: true }),
  ).toBeVisible();
  await expect(currentBlock).toHaveAttribute("aria-current", "true");
  await page.screenshot({
    path: test.info().outputPath("outline-active-desktop.png"),
    fullPage: true,
  });

  // A requested switch must not move the marker away from an unsaved editor.
  await page
    .getByLabel("Content", { exact: true })
    .fill("Unsaved introduction");
  const other = outline.getByRole("button", {
    name: "Other module",
    exact: true,
  });
  await other.click();
  // The modal hides the outline from assistive technology while it is open.
  await expect(
    page.locator('.course-outline .outline-node[aria-current="true"]'),
  ).toHaveText("Intro block");
  await expect(
    page
      .locator(".course-outline .outline-node")
      .filter({ hasText: /^Other module$/ }),
  ).not.toHaveAttribute("aria-current");
  await page.getByRole("button", { name: "Stay", exact: true }).click();
  await other.click();
  await page
    .getByRole("button", { name: "Discard and switch", exact: true })
    .click();
  await expect(other).toHaveAttribute("aria-current", "true");
  await expect(outline.locator(".outline-active-branch")).toHaveCount(0);
  await expect(currentBlock).not.toHaveAttribute("aria-current");

  await outline
    .getByRole("button", { name: "Add module", exact: true })
    .click();
  await expect(
    outline.getByRole("button", { name: "Add module", exact: true }),
  ).toHaveAttribute("aria-current", "true");
  await outline
    .getByRole("button", { name: "Course details", exact: true })
    .click();
  await expect(
    outline.getByRole("button", { name: "Course details", exact: true }),
  ).toHaveAttribute("aria-current", "true");
  await currentBlock.click();
  await page.evaluate(() =>
    document.documentElement.setAttribute("data-theme", "dark"),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(currentBlock).toHaveAttribute("aria-current", "true");
  await page.screenshot({
    path: test.info().outputPath("outline-active-mobile-dark.png"),
    fullPage: true,
  });
});

test("link blocks validate before saving, preview destinations and preserve or clear labels", async ({
  page,
}) => {
  const { writes } = await builder(page);
  await page.getByLabel("Text type", { exact: true }).selectOption("link");
  await page
    .getByLabel("Link URL", { exact: true })
    .fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByText(/Enter one http:\/\/ or https:\/\/ URL/),
  ).toBeVisible();
  expect(writes).toHaveLength(0);
  await expect(
    page.getByRole("button", { name: "Check link", exact: true }),
  ).toBeDisabled();
  await page
    .getByLabel("Link URL", { exact: true })
    .fill("https://chatgpt.com/");
  await page.getByLabel("Link label", { exact: true }).fill("Open ChatGPT");
  const preview = page.getByRole("region", { name: "Block preview" });
  await expect(
    preview.getByRole("link", { name: "Open ChatGPT", exact: true }),
  ).toHaveAttribute("href", "https://chatgpt.com/");
  await expect(preview.getByRole("link")).toHaveAttribute(
    "rel",
    "noopener noreferrer",
  );
  await expect(
    preview.getByText("Opens chatgpt.com in a new tab"),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Check link", exact: true }),
  ).toHaveAttribute("target", "_blank");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({
    mini_lesson_id: 30,
    content_type: "text",
    text_type: "link",
    content: "https://chatgpt.com/",
    media_metadata: { label: "Open ChatGPT" },
  });
  await expect(
    page.getByRole("button", { name: "Link block", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Link URL", { exact: true })
    .fill("https://example.org/new");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]).not.toHaveProperty("media_metadata");
  await page.getByLabel("Link label", { exact: true }).fill("");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => writes.length).toBe(3);
  expect(writes[2].media_metadata).toBeNull();
});

test("long prompts remain literal, copy exactly, save and reopen with whitespace intact", async ({
  page,
}, testInfo) => {
  const prompt =
    'You are a tutor for {{grade}}.\n\n  <task>Explain [fractions] 📚</task>\n<script>window.promptExecuted = true</script>\n```js\n  const path = "C:\\notes";\n```\nhttps://example.org/tools\n' +
    "Keep my words and indentation. ".repeat(1100);
  const { writes } = await builder(page);
  await page.getByLabel("Text type", { exact: true }).selectOption("prompt");
  await page.getByLabel("Prompt text", { exact: true }).fill(prompt);
  const preview = page.getByRole("region", { name: "Block preview" });
  expect(await preview.locator("pre").textContent()).toBe(prompt);
  await expect(preview.locator("script,iframe,.link-preview,a")).toHaveCount(0);
  await expect(page.getByLabel("Link label", { exact: true })).toHaveCount(0);
  await preview
    .getByRole("button", { name: "Copy prompt", exact: true })
    .click();
  expect(
    await page.evaluate(() => (window as unknown as { copied: string }).copied),
  ).toBe(prompt);
  await expect(
    preview.getByText("Prompt copied", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].content).toBe(prompt);
  await page.reload();
  for (const name of ["Module", "Lesson", "Mini lesson"])
    await page
      .getByRole("button", { name: `Expand ${name}`, exact: true })
      .click();
  await page.getByRole("button", { name: "Prompt block", exact: true }).click();
  await expect(page.getByLabel("Prompt text", { exact: true })).toHaveValue(
    prompt,
  );
  await page
    .getByLabel("Prompt text", { exact: true })
    .fill(
      "You are a patient tutor for {{grade}}.\n\n  <task>Explain fractions with a local example.</task>\n\nKeep the indentation and [placeholders].",
    );
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .locator(".block-form")
    .screenshot({ path: testInfo.outputPath("prompt-editor-mobile.png") });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const result = await new AxeBuilder({ page })
    .include(".block-form")
    .analyze();
  expect(
    result.violations.filter((v) =>
      ["critical", "serious"].includes(v.impact || ""),
    ),
  ).toEqual([]);
});

test("formula and prompt cannot be emptied, and converting to media omits the text subtype", async ({
  page,
}) => {
  const { writes } = await builder(page, {
    id: 40,
    content_type: "text",
    text_type: "formula",
    content: "x^2",
    media_metadata: null,
  });
  await page.getByLabel("Content", { exact: true }).fill("   ");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByText(
      "Formula blocks need non-empty LaTeX. Delete the block to remove a formula.",
    ),
  ).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.getByLabel("Text type", { exact: true }).selectOption("prompt");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByText("Text blocks need non-empty content."),
  ).toBeVisible();
  await page
    .getByLabel("Content type *", { exact: true })
    .selectOption("image");
  await page
    .getByLabel("Media url", { exact: true })
    .fill("https://example.org/image.png");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({
    content_type: "image",
    media_url: "https://example.org/image.png",
  });
  expect(writes[0]).not.toHaveProperty("text_type");
});

test("nested label errors retain draft and dirty navigation; unknown save outcomes block repeats", async ({
  page,
}) => {
  await builder(page, {
    id: 40,
    content_type: "text",
    text_type: "link",
    content: "https://chatgpt.com/",
    media_metadata: { label: "Open ChatGPT" },
  });
  let writes = 0;
  await page.route("**/api/v1/tutor/content/mini-lesson-blocks/40", (route) => {
    writes++;
    return route.fulfill({
      status: writes === 1 ? 422 : 500,
      json: {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: writes === 1 ? "Label rejected" : "Save unavailable",
          details:
            writes === 1
              ? { "media_metadata.label": ["Use a clearer label"] }
              : {},
        },
      },
    });
  });
  await page.getByLabel("Link label", { exact: true }).fill("Keep this label");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByText("Use a clearer label", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Link label", { exact: true })).toHaveValue(
    "Keep this label",
  );
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "You have unsaved changes" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Stay", exact: true }).click();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Save changes", exact: true }),
  ).toBeDisabled();
  expect(writes).toBe(2);
  await page
    .getByRole("button", { name: "Check saved blocks", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Load saved block", exact: true })
    .click();
  await expect(page.getByLabel("Link label", { exact: true })).toHaveValue(
    "Open ChatGPT",
  );
  await expect(
    page.getByRole("button", { name: "Save changes", exact: true }),
  ).toBeEnabled();
});

test("complete course preview renders stored links and prompts with safe interactions", async ({
  page,
}) => {
  await builder(
    page,
    {
      id: 40,
      content_type: "text",
      text_type: "prompt",
      content: "Summarize {{topic}}.\n  Keep <tags>.",
    },
    [
      {
        id: 41,
        content_type: "text",
        text_type: "link",
        content: "https://chatgpt.com/",
        media_metadata: { label: "Open ChatGPT" },
      },
    ],
  );
  await page
    .getByRole("button", { name: "Preview course", exact: true })
    .click();
  const preview = page.getByRole("dialog", { name: "Creator course preview" });
  await expect(
    preview.getByRole("link", { name: "Open ChatGPT", exact: true }),
  ).toHaveAttribute("href", "https://chatgpt.com/");
  await expect(
    preview.getByLabel("Prompt content", { exact: true }),
  ).toHaveText("Summarize {{topic}}.\n  Keep <tags>.");
  await preview
    .getByRole("button", { name: "Copy prompt", exact: true })
    .click();
  expect(
    await page.evaluate(() => (window as unknown as { copied: string }).copied),
  ).toBe("Summarize {{topic}}.\n  Keep <tags>.");
});

test("audio previews request a fresh link on play and resume without autoplay", async ({
  page,
}) => {
  await builder(page, {
    id: 40,
    content_type: "audio",
    media_metadata: {
      title: "Private recording",
      duration_seconds: 10,
      format: "wav",
    },
  });
  let requests = 0;
  await page.route(
    "**/api/v1/tutor/content/mini-lesson-blocks/40/audio-url",
    (route) => {
      requests++;
      return route.fulfill({
        json: {
          data: {
            playback_url: `https://audio.example.test/play?v=${requests}`,
            expires_at: "2030-01-01T00:00:00Z",
          },
          success: true,
        },
      });
    },
  );
  const wav = Buffer.alloc(44 + 160000);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(160000, 40);
  await page.route("https://audio.example.test/play?*", (route) =>
    route.fulfill({ contentType: "audio/wav", body: wav }),
  );
  expect(requests).toBe(0);
  await page.getByRole("button", { name: "Play audio", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause audio", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Playback speed").selectOption("1.5");
  await page.getByRole("button", { name: "Pause audio", exact: true }).click();
  await page.getByRole("button", { name: "Play audio", exact: true }).click();
  await expect.poll(() => requests).toBe(2);
  await expect(
    page.getByRole("button", { name: "Pause audio", exact: true }),
  ).toBeVisible();
  expect(
    await page
      .locator(".audio-block audio")
      .evaluate((el: HTMLAudioElement) => el.playbackRate),
  ).toBe(1.5);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .locator(".block-form")
    .screenshot({ path: "test-results/audio-editor-mobile.png" });
  const accessibility = await new AxeBuilder({ page })
    .include(".block-form")
    .analyze();
  expect(
    accessibility.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact || ""),
    ),
  ).toEqual([]);
});

test("button creation wraps reveal payload and existing buttons edit reveal by its own ID", async ({
  page,
}) => {
  const { writes } = await builder(page);
  await page
    .getByLabel("Content type *", { exact: true })
    .selectOption("button");
  await page.getByLabel("Button label *", { exact: true }).fill("Show example");
  await page.getByLabel("Button gesture").selectOption("hold");
  await page.getByLabel("Text type", { exact: true }).selectOption("formula");
  await page.getByLabel("Content", { exact: true }).fill("x^2");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({
    content_type: "button",
    media_metadata: { label: "Show example", gesture: "hold" },
    reveal: { content_type: "text", text_type: "formula", content: "x^2" },
    mini_lesson_id: 30,
  });
  expect(writes[0]).not.toHaveProperty("media_url");
});
for (const gesture of ["tap", "hold", "double_tap", "slide"])
  test(`button ${gesture} preview opens, cancels and supports keyboard`, async ({
    page,
  }) => {
    const { writes } = await builder(page, {
      id: 40,
      content_type: "button",
      media_metadata: { label: "Show answer", gesture },
      reveal_block: {
        id: 41,
        content_type: "text",
        text_type: "formula",
        content: "x^2",
        is_published: true,
      },
    });
    const trigger = page.locator(".button-reveal").getByRole("button", {
      name: "Show answer",
      exact: true,
    });
    const dialog = page.getByRole("dialog", {
      name: "Show answer",
      exact: true,
    });
    if (gesture === "hold") {
      await trigger.hover();
      await page.mouse.down();
      await page.waitForTimeout(150);
      await page.mouse.up();
      await expect(dialog).toHaveCount(0);
      await trigger.hover();
      await page.mouse.down();
      await expect(dialog).toBeVisible();
      await page.mouse.up();
    } else if (gesture === "double_tap") {
      await trigger.click();
      await expect(dialog).toHaveCount(0);
      await trigger.dblclick();
    } else if (gesture === "slide") {
      const handle = page.getByRole("button", { name: "Slide to Show answer" }),
        box = await page.locator(".reveal-track").boundingBox();
      await handle.hover();
      await page.mouse.down();
      await page.mouse.move(box!.x + box!.width * 0.95, box!.y + 24, {
        steps: 8,
      });
      await page.mouse.up();
    } else await trigger.click();
    await expect(dialog.locator(".katex")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.press("Enter");
    await expect(dialog).toBeVisible();
    await page.getByRole("button", { name: "Close dialog" }).click();
    expect(writes).toHaveLength(0);
    await expect(
      page.getByLabel("Content type *", { exact: true }),
    ).toBeDisabled();
    if (gesture === "tap") {
      await page.setViewportSize({ width: 390, height: 844 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await trigger.click();
      await page.screenshot({ path: "test-results/button-reveal-mobile.png" });
      const accessibility = await new AxeBuilder({ page })
        .include('[role="dialog"]')
        .analyze();
      expect(
        accessibility.violations.filter((v) =>
          ["serious", "critical"].includes(v.impact || ""),
        ),
      ).toEqual([]);
    }
  });
test("button metadata and reveal edits use separate IDs without nested updates", async ({
  page,
}) => {
  await builder(page, {
    id: 40,
    content_type: "button",
    media_metadata: { label: "Show answer", gesture: "tap" },
    reveal_block: {
      id: 41,
      content_type: "text",
      text_type: "formula",
      content: "x^2",
      is_published: true,
    },
  });
  const edits: { id: string; body: RecordData }[] = [];
  await page.route("**/api/v1/tutor/content/mini-lesson-blocks/*", (route) => {
    edits.push({
      id: route.request().url().split("/").at(-1)!,
      body: route.request().postDataJSON(),
    });
    return route.fulfill({ json: { success: true, data: {} } });
  });
  await page
    .getByLabel("Button label *", { exact: true })
    .fill("Worked answer");
  await page.getByLabel("Content", { exact: true }).fill("y^2");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => edits.length).toBe(2);
  expect(edits[0]).toMatchObject({
    id: "40",
    body: { media_metadata: { label: "Worked answer", gesture: "tap" } },
  });
  expect(edits[0].body).not.toHaveProperty("reveal");
  expect(edits[0].body).not.toHaveProperty("content_type");
  expect(edits[1]).toMatchObject({ id: "41", body: { content: "y^2" } });
});

test("button audio creation nests the verified upload token without a public media URL", async ({
  page,
}) => {
  const { writes } = await builder(page);
  await page.route(
    "**/api/v1/tutor/content/mini-lesson-blocks/audio-uploads",
    (r) =>
      r.fulfill({
        json: {
          success: true,
          data: {
            method: "PUT",
            upload_url: "https://audio.example.test/button-upload",
            upload_token: "reveal-token",
            headers: { "Content-Type": "audio/wav" },
            max_size_bytes: 125829120,
          },
        },
      }),
  );
  await page.route("https://audio.example.test/button-upload", (r) =>
    r.fulfill({ status: 200, body: "" }),
  );
  await page
    .getByLabel("Content type *", { exact: true })
    .selectOption("button");
  await page
    .getByLabel("Button label *", { exact: true })
    .fill("Hear explanation");
  await page
    .getByLabel("Content type *", { exact: true })
    .selectOption("audio");
  await page.getByLabel("Audio title", { exact: true }).fill("Explanation");
  await page.getByLabel("Audio file", { exact: true }).setInputFiles({
    name: "explain.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from("fixture"),
  });
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({
    content_type: "button",
    reveal: {
      content_type: "audio",
      upload_token: "reveal-token",
      media_metadata: { title: "Explanation" },
    },
  });
  expect(writes[0].reveal as RecordData).not.toHaveProperty("media_url");
});
test("audio reveal uses its own private playback ID only on demand and cleans up on close", async ({
  page,
}) => {
  await builder(page, {
    id: 40,
    content_type: "button",
    media_metadata: { label: "Hear answer", gesture: "tap" },
    reveal_block: {
      id: 41,
      content_type: "audio",
      media_metadata: { title: "Answer", format: "wav", duration_seconds: 10 },
      audio_file: { version: 1 },
    },
  });
  let calls = 0;
  await page.route(
    "**/api/v1/tutor/content/mini-lesson-blocks/41/audio-url",
    (r) => {
      calls++;
      return r.fulfill({
        status: 403,
        json: { success: false, error: { message: "Preview unavailable" } },
      });
    },
  );
  expect(calls).toBe(0);
  await page
    .locator(".button-reveal")
    .getByRole("button", { name: "Hear answer", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Hear answer", exact: true });
  await dialog.getByRole("button", { name: "Play audio", exact: true }).click();
  await expect.poll(() => calls).toBe(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page
    .locator(".button-reveal")
    .getByRole("button", { name: "Hear answer", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog", { name: "Hear answer", exact: true })
      .getByRole("alert"),
  ).toHaveCount(0);
});

test("new button drafts can return to ordinary types and preserve the preceding text draft", async ({
  page,
}) => {
  const { writes } = await builder(page);
  const content = page.getByRole("textbox", { name: "Content", exact: true });
  await content.fill("Keep this explanation");
  await page
    .getByLabel("Content type *", { exact: true })
    .selectOption("button");
  await page.getByLabel("Block type", { exact: true }).selectOption("text");
  await expect(
    page.getByRole("textbox", { name: "Content", exact: true }),
  ).toHaveText("Keep this explanation");
  await expect(page.getByLabel("Content type *", { exact: true })).toHaveValue(
    "text",
  );
  await page
    .getByLabel("Content type *", { exact: true })
    .selectOption("button");
  await page.getByLabel("Block type", { exact: true }).selectOption("image");
  await expect(page.getByLabel("Button label *", { exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByLabel("Content type *", { exact: true })).toHaveValue(
    "image",
  );
  expect(writes).toHaveLength(0);
  await page
    .getByLabel("Media url", { exact: true })
    .fill("https://example.org/image.png");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({
    content_type: "image",
    media_url: "https://example.org/image.png",
  });
  expect(writes[0]).not.toHaveProperty("reveal");
});
