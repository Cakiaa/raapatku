// Menjalankan src/ langsung (tanpa build) saat development: node -r ./babel-register.js src/main.js
// @babel/register 8 berupa modul ESM: require() mengembalikan namespace, fungsinya ada di .default.
require('@babel/register').default({ extensions: ['.js'], ignore: [/node_modules/] })
