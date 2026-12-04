/** Kept outside the "use client" module so the server layout can inline it. Same rules as lib/app/theme.ts. */
export const THEME_KEY = "panchayat-theme-v1";
export const THEME_HEAD_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_KEY}")||"dark";var l=c==="light"||(c==="system"&&matchMedia("(prefers-color-scheme: light)").matches);document.documentElement.setAttribute("data-theme",l?"light":"dark");}catch(e){}})();`;
