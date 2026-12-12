// Builds dist/marble-rush-v3.html: one self-contained file (CSS + JS inlined).
// Usage: node build.js
const fs = require('fs'), path = require('path');
const src = p => fs.readFileSync(path.join(__dirname, 'src', p), 'utf8');
let html = src('index.html');
html = html.replace('<!--STYLE-->', () => '<style>\n' + src('style.css') + '\n</style>');
const js = ['physics.js', 'rules.js', 'game.js'].map(f => `<script>\n/* ${f} */\n${src(f)}\n</script>`).join('\n');
html = html.replace('<!--SCRIPTS-->', () => js);
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'marble-rush-v3.html'), html);
console.log('built dist/marble-rush-v3.html', (html.length / 1024).toFixed(1) + ' KB');
