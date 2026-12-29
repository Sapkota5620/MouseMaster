export default {
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    coverage: {
      include: [
        'background/**',
        'shared/**',
        'options/map.js',
        'options/zones.js',
        'manager/model.js',
      ],
      thresholds: { lines: 80, functions: 80, branches: 75, statements: 80 },
    },
  },
};
