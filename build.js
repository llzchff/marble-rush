// Builds dist/marble-rush-v6.html: one self-contained file (CSS + JS inlined).
// Usage: node build.js
const fs = require('fs'), path = require('path');
const src = p => fs.readFileSync(path.join(__dirname, 'src', p), 'utf8');
let html = src('index.html');
html = html.replace('<!--STYLE-->', () => '<style>\n' + src('style.css') + '\n</style>');
const three = fs.readFileSync(path.join(__dirname, 'vendor', 'three-r187.min.js'), 'utf8');
const js = `<script>\n/* three.js r187 (MIT), bundled locally: no network needed */\n${three}\n</script>\n` + ['physics.js', 'rules.js', 'bank.js', 'pile-template.js', 'marbles3d.js', 'render3d.js', 'game.js'].map(f => `<script>\n/* ${f} */\n${src(f)}\n</script>`).join('\n');
html = html.replace('<!--SCRIPTS-->', () => js);
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'marble-rush-v6.html'), html);
console.log('built dist/marble-rush-v6.html', (html.length / 1024).toFixed(1) + ' KB');
