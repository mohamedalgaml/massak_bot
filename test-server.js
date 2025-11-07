const http = require('http');

const options = {
  hostname: 'localhost',
  port: 3000,
  path: '/api/health',
  method: 'GET'
};

const req = http.request(options, (res) => {
  let data = '';

  res.on('data', (chunk) => {
    data += chunk;
  });

  res.on('end', () => {
    console.log('حالة الخادم:');
    console.log(JSON.parse(data));
  });
});

req.on('error', (error) => {
  console.error('خطأ في الاتصال:', error);
});

req.end();