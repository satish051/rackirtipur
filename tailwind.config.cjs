module.exports = {
  content: ['./views/**/*.ejs'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Poppins', 'sans-serif'],
        heading: ['Montserrat', 'sans-serif'],
      },
      colors: {
        'rota-cranberry': '#d91b5c',
        'rota-gold': '#f7a81b',
        'rota-blue': '#005b9f',
      },
    },
  },
  safelist: [
    'bg-rota-cranberry',
    'bg-rota-gold',
    'bg-rota-blue',
    'text-white',
    {
      pattern: /^(bg|border|text)-(amber|blue|cyan|emerald|fuchsia|gray|green|indigo|lime|neutral|orange|pink|purple|red|rose|sky|slate|stone|teal|violet|yellow|zinc)-(400|500|600|700)$/,
    },
  ],
};
