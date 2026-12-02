// The edit of the progress/button message was refused: rebuild the reply item (an error item has no reply fields) and send it as a new message.
const reply = $('Build message').first().json;
return [{ json: { ...reply, mode: 'send' } }];
