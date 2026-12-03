import {defineConfig} from "vite";
export default defineConfig({base:"./",optimizeDeps:{exclude:["@classcad/smlibwasm","rhino3dm","web-ifc"]},build:{outDir:"build",target:"esnext"},worker:{format:"es"}});
