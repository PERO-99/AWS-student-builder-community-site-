

async function testEmail() {
  try {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        service_id: 'service_wam712m',
        template_id: 'template_t6if5nx',
        user_id: 'o-ytsuSCOXP54Dz2a',
        template_params: {
          student_name: 'Test Name',
          student_email: 'test@example.com',
          college: 'Test College',
          year: '1st year',
          track: 'DevOps',
          phone: '1234567890',
          time: new Date().toString()
        }
      })
    });
    
    const text = await res.text();
    console.log('Status:', res.status);
    console.log('Response:', text);
  } catch (err) {
    console.error('Fetch error:', err);
  }
}

testEmail();

