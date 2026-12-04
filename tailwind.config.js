const daisyuiColorObj = require("daisyui/src/theming/index");

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: [
    "./renderer/pages/**/*.{js,ts,jsx,tsx}",
    "./renderer/components/**/*.{js,ts,jsx,tsx}",
  ],
  safelist: [
    ...[...Array(101).keys()].flatMap((index) => [
      `group-hover:scale-[${index * 10}%]`,
      `group-hover:scale-[${index * 10}%]`,
    ]),
  ],
  prefix: "",
  theme: {
    extend: {
      fontFamily: {
        sans: ["Satoshi", "sans-serif"],
        display: ["Bricolage Grotesque", "sans-serif"],
      },
      animation: {
        marquee: "marquee 25s linear infinite",
        marquee2: "marquee2 25s linear infinite",
      },
      keyframes: {
        marquee: {
          "0%": { transform: "translateX(0%)" },
          "100%": { transform: "translateX(-100%)" },
        },
        marquee2: {
          "0%": { transform: "translateX(100%)" },
          "100%": { transform: "translateX(0%)" },
        },
      },
      container: {
        center: true,
        padding: "2rem",
        screens: {
          "2xl": "1400px",
        },
      },
      spacing: {
        128: "28rem",
      },
      colors: {
        // Brand colours come from CSS variables so light and dark modes
        // can swap them (see globals.css, "PARAMOUNT DIGITAL THEME").
        pd: {
          ink: "rgb(var(--pd-ink) / <alpha-value>)",
          navy: "rgb(var(--pd-navy) / <alpha-value>)",
          "navy-light": "rgb(var(--pd-navy-light) / <alpha-value>)",
          "on-navy": "rgb(var(--pd-on-navy) / <alpha-value>)",
          blue: "rgb(var(--pd-blue) / <alpha-value>)",
          link: "rgb(var(--pd-link) / <alpha-value>)",
          text: "rgb(var(--pd-text) / <alpha-value>)",
          muted: "rgb(var(--pd-muted) / <alpha-value>)",
          muted2: "rgb(var(--pd-muted2) / <alpha-value>)",
          line: "rgb(var(--pd-line) / <alpha-value>)",
          line2: "rgb(var(--pd-line2) / <alpha-value>)",
          card: "rgb(var(--pd-card) / <alpha-value>)",
          surface2: "rgb(var(--pd-surface2) / <alpha-value>)",
          surface3: "rgb(var(--pd-surface3) / <alpha-value>)",
          teal: "rgb(var(--pd-teal) / <alpha-value>)",
          "teal-dark": "rgb(var(--pd-teal-dark) / <alpha-value>)",
          amber: "rgb(var(--pd-amber) / <alpha-value>)",
          red: "rgb(var(--pd-red) / <alpha-value>)",
          warn: "rgb(var(--pd-warn) / <alpha-value>)",
        },
        border: "#ededed",
        input: "#dedede",
        ring: "#01C6A3",
        background: daisyuiColorObj["base-100"],
        foreground: daisyuiColorObj["base-content"],
        primary: {
          DEFAULT: daisyuiColorObj["primary"],
          foreground: daisyuiColorObj["primary-content"],
        },
        secondary: {
          DEFAULT: daisyuiColorObj["secondary"],
          foreground: daisyuiColorObj["secondary-content"],
        },
        destructive: {
          DEFAULT: daisyuiColorObj["error"],
          foreground: daisyuiColorObj["error-content"],
        },
        muted: {
          DEFAULT: daisyuiColorObj["base-300"],
          foreground: daisyuiColorObj["base-content"],
        },
        accent: {
          DEFAULT: daisyuiColorObj["accent"],
          foreground: daisyuiColorObj["accent-content"],
        },
        popover: {
          DEFAULT: daisyuiColorObj["base-100"],
          foreground: daisyuiColorObj["base-content"],
        },
        card: {
          DEFAULT: daisyuiColorObj["base-100"],
          foreground: daisyuiColorObj["base-content"],
        },
      },
      borderRadius: {
        lg: "var(--rounded-btn)",
        md: "calc(var(--rounded-btn) - 2px)",
        sm: "calc(var(--rounded-btn) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [
    require("daisyui"),
    require("tailwindcss-animate"),
    require("tailwind-scrollbar"),
    require("@tailwindcss/typography"),
  ],
  daisyui: {
    darkTheme: "paramount",
    themes: [
      {
        // Paramount Digital light / editorial theme (default).
        paramount: {
          primary: "#008475",
          "primary-content": "#ffffff",
          secondary: "#01C6A3",
          "secondary-content": "#0b2b26",
          accent: "#01C6A3",
          "accent-content": "#0b2b26",
          neutral: "#1a1a1a",
          "neutral-content": "#ffffff",
          "base-100": "#ffffff",
          "base-200": "#f6f7f8",
          "base-300": "#ededed",
          "base-content": "#2a2a2a",
          info: "#008475",
          success: "#01C6A3",
          "success-content": "#0b2b26",
          warning: "#E8A828",
          "warning-content": "#3a2a05",
          error: "#DA1A50",
          "error-content": "#ffffff",
          "--rounded-box": "14px",
          "--rounded-btn": "9px",
          "--rounded-badge": "20px",
          "--animation-btn": "0.2s",
          "--animation-input": "0.2s",
          "--btn-focus-scale": "0.98",
          "--border-btn": "1px",
          "--tab-border": "1px",
          "--tab-radius": "9px",
        },
      },
      {
        // Paramount Digital dark mode, built on the brand navy.
        "paramount-dark": {
          primary: "#2ED3B5",
          "primary-content": "#07131a",
          secondary: "#01C6A3",
          "secondary-content": "#07131a",
          accent: "#01C6A3",
          "accent-content": "#07131a",
          neutral: "#E9EDFD",
          "neutral-content": "#0C1332",
          "base-100": "#0D1330",
          "base-200": "#141B3C",
          "base-300": "#222A52",
          "base-content": "#E2E5F0",
          info: "#2ED3B5",
          success: "#01C6A3",
          "success-content": "#07131a",
          warning: "#E8A828",
          "warning-content": "#2a1d02",
          error: "#EC3C6E",
          "error-content": "#ffffff",
          "--rounded-box": "14px",
          "--rounded-btn": "9px",
          "--rounded-badge": "20px",
          "--animation-btn": "0.2s",
          "--animation-input": "0.2s",
          "--btn-focus-scale": "0.98",
          "--border-btn": "1px",
          "--tab-border": "1px",
          "--tab-radius": "9px",
        },
      },
      {
        upscayl: {
          primary: "#334155",
          secondary: "#4f46e5",
          accent: "#6d28d9",
          neutral: "#475569",
          "base-100": "#1e293b",
          "base-200": "#0f172a",
          "base-300": "#020617",
          "--rounded-btn": "2rem", // border radius rounded-btn utility class, used in buttons and similar element
          "--rounded-badge": "2rem", // border radius rounded-badge utility class, used in badges and similar
          "--animation-btn": "0.5s", // duration of animation when you click on button
          "--animation-input": "0.5s", // duration of animation for inputs like checkbox, toggle, radio, etc
          "--btn-text-case": "uppercase", // set default text transform for buttons
          "--btn-focus-scale": "0.95", // scale transform of button when you focus on it
          "--border-btn": "1px", // border width of buttons
          "--tab-border": "1px", // border width of tabs
          "--tab-radius": "0.5rem", // border radius of tabs
        },
      },
      "light",
      "dark",
      "cupcake",
      "bumblebee",
      "emerald",
      "corporate",
      "synthwave",
      "retro",
      "cyberpunk",
      "valentine",
      "halloween",
      "garden",
      "forest",
      "aqua",
      "lofi",
      "pastel",
      "fantasy",
      "wireframe",
      "black",
      "luxury",
      "dracula",
      "cmyk",
      "autumn",
      "business",
      "acid",
      "lemonade",
      "night",
      "coffee",
      "winter",
    ],
  },
};

// @layer base {
//   :root {
//     --background: 0 0% 100%;
//     --foreground: 222.2 84% 4.9%;
//     --card: 0 0% 100%;
//     --card-foreground: 222.2 84% 4.9%;
//     --popover: 0 0% 100%;
//     --popover-foreground: 222.2 84% 4.9%;
//     --primary: 222.2 47.4% 11.2%;
//     --primary-foreground: 210 40% 98%;
//     --secondary: 210 40% 96.1%;
//     --secondary-foreground: 222.2 47.4% 11.2%;
//     --muted: 210 40% 96.1%;
//     --muted-foreground: 215.4 16.3% 46.9%;
//     --accent: 210 40% 96.1%;
//     --accent-foreground: 222.2 47.4% 11.2%;
//     --destructive: 0 84.2% 60.2%;
//     --destructive-foreground: 210 40% 98%;
//     --border: 214.3 31.8% 91.4%;
//     --input: 214.3 31.8% 91.4%;
//     --ring: 222.2 84% 4.9%;
//     --radius: 0.5rem;
//   }

//   .dark {
//     --background: 222.2 84% 4.9%;
//     --foreground: 210 40% 98%;
//     --card: 222.2 84% 4.9%;
//     --card-foreground: 210 40% 98%;
//     --popover: 222.2 84% 4.9%;
//     --popover-foreground: 210 40% 98%;
//     --primary: 210 40% 98%;
//     --primary-foreground: 222.2 47.4% 11.2%;
//     --secondary: 217.2 32.6% 17.5%;
//     --secondary-foreground: 210 40% 98%;
//     --muted: 217.2 32.6% 17.5%;
//     --muted-foreground: 215 20.2% 65.1%;
//     --accent: 217.2 32.6% 17.5%;
//     --accent-foreground: 210 40% 98%;
//     --destructive: 0 62.8% 30.6%;
//     --destructive-foreground: 210 40% 98%;
//     --border: 217.2 32.6% 17.5%;
//     --input: 217.2 32.6% 17.5%;
//     --ring: 212.7 26.8% 83.9;
//   }
// }
