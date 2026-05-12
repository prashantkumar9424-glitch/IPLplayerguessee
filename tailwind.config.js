/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        pitch: {
          50: "#eef8ef",
          100: "#d8efda",
          400: "#6cbf71",
          600: "#20753f",
          700: "#185d32",
          900: "#0b2818"
        },
        night: {
          900: "#07131f"
        },
        amberburst: "#ffb34d",
        neon: "#9ef0c3"
      },
      boxShadow: {
        glow: "0 0 40px rgba(158, 240, 195, 0.18)"
      },
      backgroundImage: {
        "stadium-sky":
          "radial-gradient(circle at top, rgba(93,169,255,0.3), transparent 38%), linear-gradient(180deg, #07131f 0%, #0b2236 36%, #0d3a29 100%)"
      }
    }
  },
  plugins: []
};
