import { test,expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const discordInvite="https://discord.gg/Ax6YKSK6XH";

test("catalog, artwork, search, filters, and navigation",async ({page},info)=>{
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("console",message=>{if(message.type()==="error") errors.push(message.text());});
  await page.goto("/");
  await expect(page.getByRole("heading",{level:1})).toContainText("Discover games");
  expect(await page.locator(".product-card img").count()).toBeGreaterThan(2);
  const forzaCard=page.locator(".product-card").filter({hasText:"Forza Horizon 6"});
  await expect(forzaCard.locator("img")).toBeVisible();
  expect(await forzaCard.locator("img").evaluate(image=>getComputedStyle(image).objectFit)).toBe("contain");
  await expect(page.getByRole("heading",{name:"Forza Horizon 6"})).toBeVisible();
  await expect(page.getByText("SuperTuxKart")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Special offers",exact:true})).toHaveCount(0);
  const spotlight=page.getByRole("region",{name:"Find your next game"});
  await expect(spotlight.getByRole("link",{name:"Browse Steam"})).toHaveAttribute("href",/steampowered/);
  await expect(spotlight.getByRole("link",{name:"View official GTA VI details"})).toHaveAttribute("href","https://www.rockstargames.com/VI");
  await expect(spotlight.getByRole("article")).toHaveCount(2);
  for (const card of await spotlight.getByRole("article").all())
    await expect(card.getByRole("link",{name:"Join Nightmare Hub on Discord"})).toHaveAttribute("href","https://discord.gg/Ax6YKSK6XH");
  const wheel=spotlight.getByRole("complementary",{name:"Chance to win"});
  await expect(wheel.getByText("₹50 per spin · Currently unavailable")).toBeVisible();
  await expect(wheel.getByRole("button")).toHaveCount(0);
  await mkdir("qa",{recursive:true});
  await page.screenshot({path:"qa/nightmare-"+info.project.name+".jpg",fullPage:true,caret:"initial"});
  const input=page.getByRole("searchbox",{name:"Search catalog"});
  await input.fill("PRAGMATA");
  await expect(page.getByRole("list",{name:"Search suggestions"}).getByRole("link",{name:/PRAGMATA/})).toBeVisible();
  await page.getByRole("button",{name:"Explore",exact:true}).click();
  await expect(page.getByRole("article").filter({hasText:"PRAGMATA"}).first()).toBeVisible();
  await expect(page.getByRole("article").filter({hasText:"Nioh 3"})).toHaveCount(0);
  await page.getByRole("button",{name:"Software",exact:true}).click();
  await expect(page.getByText("No matching products")).toBeVisible();
  await page.getByText("Sort and filter",{exact:true}).click();
  await page.getByRole("button",{name:"Clear filters"}).click();
  await expect(page.locator(".section-heading .chip")).toContainText("items");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  expect(errors).toEqual([]);
});

test("catalog examples cannot be purchased",async ({page})=>{
  await page.goto("/products/grand-theft-auto-vi");
  await expect(page.getByRole("heading",{name:"Grand Theft Auto VI",level:1})).toBeVisible();
  await expect(page.getByText("This title is unavailable for purchase.",{exact:false})).toBeVisible();
  await expect(page.getByRole("button",{name:"Add to bag"})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Buy now"})).toHaveCount(0);
  await expect(page.getByRole("link",{name:"Ask Nightmare Hub on Discord"})).toHaveAttribute("href",discordInvite);
  await expect(page.getByRole("navigation",{name:"Footer"}).getByRole("link",{name:"Nightmare Hub Discord"})).toHaveAttribute("href",discordInvite);
  await page.getByRole("button",{name:"Bag (0)"}).click();
  await expect(page.getByRole("dialog",{name:"Shopping bag"})).toContainText("Your bag is empty");
  await expect(page.getByRole("dialog").getByRole("link",{name:"Ask Nightmare Hub on Discord"})).toHaveAttribute("href",discordInvite);
  await page.getByRole("button",{name:"Close shopping bag"}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("protected pages redirect anonymous visitors",async ({page})=>{
  for(const route of ["/dashboard","/admin"]){
    await page.goto(route);
    await expect(page).toHaveURL(/\/login\?next=/);
    await expect(page.getByRole("heading",{name:"Sign in"})).toBeVisible();
    await expect(page.getByRole("button",{name:"Sign in",exact:true})).toBeDisabled();
  }
  await page.getByRole("button",{name:"Show",exact:true}).click();
  await expect(page.getByLabel("Password",{exact:true})).toHaveAttribute("type","text");
  await page.goto("/cloud-gaming");
  await expect(page.getByRole("heading",{name:"No sessions available"})).toBeVisible();
  await expect(page.getByRole("link",{name:"Ask about cloud gaming on Discord"})).toHaveAttribute("href",discordInvite);
  await page.goto("/terms");
  await expect(page.getByText("Draft policy for review before launch.")).toBeVisible();
});


test("bag quantities and persistence with a local fixture",async ({page})=>{
  await page.addInitScript(()=>{
    if(sessionStorage.getItem("bag-fixture")) return;
    sessionStorage.setItem("bag-fixture","applied");
    localStorage.setItem("nightmare-bag-v1",JSON.stringify([{
      planId:"fixture",slug:"forza-horizon-6",title:"Test bag item",plan:"Local UI fixture",
      price:15900,stock:3,quantity:1
    }]));
  });
  await page.goto("/bag");
  await expect(page.getByRole("link",{name:"Ask Nightmare Hub on Discord"})).toHaveAttribute("href",discordInvite);
  await expect(page.getByRole("button",{name:"Bag (1)"})).toBeVisible();
  await page.getByRole("button",{name:"Increase Test bag item"}).click();
  await expect(page.getByRole("button",{name:"Bag (2)"})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button",{name:"Bag (2)"})).toBeVisible();
  await page.getByRole("link",{name:"Checkout",exact:true}).click();
  await expect(page.getByRole("link",{name:"Sign in to continue"})).toBeVisible();
  await expect(page.getByRole("link",{name:"Ask Nightmare Hub on Discord"})).toHaveAttribute("href",discordInvite);
  await page.getByRole("button",{name:"Remove Test bag item"}).click();
  await expect(page.getByRole("heading",{name:"Your bag is empty"})).toBeVisible();
});
