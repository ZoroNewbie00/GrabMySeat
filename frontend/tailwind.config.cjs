const tokens = require("./src/theme/tokens.json")

module.exports = {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    colors: tokens.colors,
    extend: {
      fontFamily: {
        sans: [tokens.fontStack],
      },
      fontSize: tokens.fontSize,
      spacing: tokens.spacing,
      borderRadius: tokens.radius,
      boxShadow: tokens.elevation,
      aspectRatio: {
        poster: tokens.geometry.posterAspect,
      },
      transitionDuration: {
        hover: tokens.motion.hover.duration,
        drawer: tokens.motion.drawer.duration,
      },
      transitionTimingFunction: {
        brand: tokens.motion.hover.easing,
      },
      keyframes: {
        countdownPulse: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.72" },
        },
        shimmer: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(100%)" },
        },
      },
      animation: {
        "countdown-pulse": `countdownPulse ${tokens.motion.pulse.duration} ${tokens.motion.pulse.easing} infinite`,
        shimmer: `shimmer ${tokens.motion.shimmer.duration} ${tokens.motion.shimmer.easing} infinite`,
      },
    },
  },
  plugins: [],
}