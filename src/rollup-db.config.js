import terser from "@rollup/plugin-terser";

export default {
    input: 'lib/db.js',
    external: ['node:sqlite'],
    output: [{
        file: './dist/db.js',
        format: 'es',
    },
        {
            file: './dist/db.min.js',
            plugins: [terser()],
            format: 'es'
        }]
}