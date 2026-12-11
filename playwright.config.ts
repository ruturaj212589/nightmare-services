import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
const edge="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const baseURL="http://127.0.0.1:3118";
export default defineConfig({
  testDir:"./tests",testMatch:"**/*.spec.ts",workers:1,timeout:75000,expect:{timeout:20000},
  use:{baseURL,headless:true,launchOptions:{executablePath:existsSync(edge)?edge:undefined}},
  webServer:{command:"npm run dev -- --hostname 127.0.0.1 --port 3118",url:baseURL,env:{NIGHTMARE_BUILD_DIR:".next-browser",NEXT_PUBLIC_SUPABASE_URL:"",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:""},reuseExistingServer:!process.env.CI,timeout:120000},
  projects:[{name:"desktop",use:{viewport:{width:1440,height:1000}}},{name:"mobile",use:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}}]
});


