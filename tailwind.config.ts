import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        coral: {
          50: "#FFF4F1",
          100: "#FFE6DF",
          200: "#FCCBC0",
          500: "#E85D3F",
          600: "#D14A2C",
          700: "#B33B22",
        },
        ink: {
          950: "#0F172A",
          900: "#111827",
          700: "#374151",
          500: "#6B7280",
          400: "#9CA3AF",
        },
        surface: {
          DEFAULT: "#FFFFFF",
          subtle: "#F7F8FA",
          muted: "#F1F3F6",
        },
        line: {
          DEFAULT: "#E5E7EB",
          subtle: "#EEF0F3",
        },
      },
      fontFamily: {
        sans: [
          "Pretendard Variable",
          "Pretendard",
          "-apple-system",
          "BlinkMacSystemFont",
          "Malgun Gothic",
          "Apple SD Gothic Neo",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
