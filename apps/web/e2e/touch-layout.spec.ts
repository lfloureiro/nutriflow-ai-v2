import { expect, test } from "@playwright/test";

// Only the isolated synthetic API used by ux-e2e.yml receives fixture writes.
let familyId: string;
test.beforeAll(async ({request}) => {
  const response = await request.post("http://127.0.0.1:8000/api/families", {data:{name:"Família QA Toque", timezone:"Europe/Lisbon"}});
  expect(response.ok()).toBe(true);
  familyId = (await response.json()).id;
  for (const first_name of ["Pessoa Um", "Pessoa Dois", "Pessoa Três", "Pessoa Quatro"]) {
    const person = await request.post(`http://127.0.0.1:8000/api/families/${familyId}/persons`, {data:{first_name, timezone:"Europe/Lisbon"}});
    expect(person.ok()).toBe(true);
  }
});

const sizes = [
  {width:320,height:640}, {width:390,height:844}, {width:768,height:1024}, {width:820,height:1180},
  {width:1024,height:768}, {width:1180,height:820}, {width:1366,height:1024},
];

for (const viewport of sizes) for (const theme of ["light", "dark"]) {
  test(`touch ${viewport.width}x${viewport.height} ${theme}: readable cards and reachable navigation`, async ({browser}) => {
    const context = await browser.newContext({viewport, hasTouch:true, isMobile:true});
    try {
      await context.addInitScript(({id,theme}) => {
        localStorage.setItem("nutriflow-family-id",id);
        localStorage.setItem("nutriflow-appearance",theme);
        localStorage.setItem("nutriflow-locale","pt-PT");
      }, {id:familyId,theme});
      const page = await context.newPage();
      // Include the account-only sign-out button when measuring the production header.
      await page.route("**/api/auth/status", r => r.fulfill({json:{enabled:true}}));
      await page.route("**/api/auth/me", r => r.fulfill({json:{username:"qa",families:[{id:familyId,name:"Família QA Toque"}]}}));
      await page.goto("http://127.0.0.1:5173/#/home");
      await expect(page.locator(".nf-home")).toBeVisible();
      await expect(page.locator(".side-nav")).toBeHidden();
      const nav = page.locator(".bottom-nav");
      await expect(nav).toBeVisible();
      const boxes = await nav.locator("button").evaluateAll(nodes => nodes.map(n => {
        const r=n.getBoundingClientRect();return {top:r.top,width:r.width,height:r.height};
      }));
      expect(boxes).toHaveLength(6);
      expect(Math.max(...boxes.map(b=>b.top))-Math.min(...boxes.map(b=>b.top))).toBeLessThan(2);
      for (const box of boxes) { expect(box.height).toBeGreaterThanOrEqual(44); expect(box.width).toBeGreaterThanOrEqual(44); }
      const home = await page.locator(".nf-home").evaluate(el => {
        const slots=[...el.querySelectorAll(".nf-day-slot")];
        const action=el.querySelector(".nf-home-actions-v3 button strong")!;
        const hero=el.querySelector(".nf-meal-hero")!.getBoundingClientRect();
        const cta=el.querySelector(".nf-meal-hero .button")!.getBoundingClientRect();
        return {heights:slots.map(s=>s.getBoundingClientRect().height),font:parseFloat(getComputedStyle(action).fontSize),ctaBottom:cta.bottom,heroBottom:hero.bottom};
      });
      expect(Math.max(...home.heights)).toBeLessThan(340);
      expect(home.font).toBeGreaterThanOrEqual(13);
      expect(home.ctaBottom).toBeLessThanOrEqual(home.heroBottom);
      for (const route of ["#/home", "#/meals?mode=week", "#/people", "#/house?tab=recipes", "#/shopping", "#/house?tab=pantry", "#/more"]) {
        await page.goto(`http://127.0.0.1:5173/${route}`);
        await expect(page.locator(".shell-main")).toBeVisible();
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
        const clipped = await page.locator(".shell-topbar button, .shell-topbar select").evaluateAll(nodes => nodes.some(el=>{
          const r=el.getBoundingClientRect();return r.width>0 && (r.left<0 || r.right>document.documentElement.clientWidth+1);
        }));
        expect(clipped, `Header actions clipped at ${route}`).toBe(false);
      }
      await nav.getByRole("button", {name:"Início",exact:true}).click();
      await expect(page.locator(".nf-home")).toBeVisible();
    } finally { await context.close(); }
  });
}

test("mouse desktops keep their sidebar at narrow and wide PC widths", async ({browser}) => {
  const context = await browser.newContext({hasTouch:false,isMobile:false});
  try {
    await context.addInitScript(id => localStorage.setItem("nutriflow-family-id",id), familyId);
    const page = await context.newPage();
    for (const width of [820,1024,1440]) {
      await page.setViewportSize({width,height:900});
      await page.goto("http://127.0.0.1:5173/#/home");
      await expect(page.locator(".nf-home")).toBeVisible();
      await expect(page.locator(".side-nav")).toBeVisible();
      await expect(page.locator(".bottom-nav")).toBeHidden();
      expect(await page.evaluate(() => document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    }
  } finally { await context.close(); }
});

test("phone account forms remain readable without zoom or horizontal scrolling", async ({browser}) => {
  const context = await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try {
    const page = await context.newPage();
    await page.route("**/api/auth/status", r=>r.fulfill({json:{enabled:true}}));
    await page.route("**/api/auth/me", r=>r.fulfill({status:401,json:{detail:"Inicia sessão"}}));
    await page.goto("http://127.0.0.1:5173/");
    await expect(page.getByRole("heading",{name:"Bem-vindo à tua mesa"})).toBeVisible();
    await page.getByRole("button",{name:"Criar conta e família",exact:true}).click();
    await expect(page.getByLabel("Nome da família")).toBeVisible();
    const inputs=await page.locator(".entry-screen input").evaluateAll(nodes=>nodes.map(el=>parseFloat(getComputedStyle(el).fontSize)));
    expect(Math.min(...inputs)).toBeGreaterThanOrEqual(16);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  } finally { await context.close(); }
});
