"""Local testing only: runs the API and polls Telegram (no public URL needed)."""
import os, sys, time, threading, requests
if os.path.exists('.env'):
    for line in open('.env'):
        k, _, v = line.strip().partition('=')
        if v and not k.startswith('#'):
            os.environ.setdefault(k, v.strip().strip('"\''))
os.environ.setdefault('WEBHOOK_SECRET', 'local-test')
sys.path.insert(0, 'api')
import index

def poll():
    url = f'https://api.telegram.org/bot{index.BOT}'
    offset = 0
    requests.post(url + '/deleteWebhook', timeout=15)
    while True:
        try:
            r = requests.get(url + '/getUpdates', params={'offset': offset, 'timeout': 25}, timeout=35).json()
            if not r.get('ok'):
                print('Telegram:', r.get('description')); time.sleep(5); continue
            for u in r['result']:
                offset = u['update_id'] + 1
                index.app.test_client().post('/api/telegram', json=u,
                    headers={'X-Telegram-Bot-Api-Secret-Token': index.SECRET})
        except Exception as e:
            print('poll error:', type(e).__name__); time.sleep(5)

if index.BOT:
    index.tg('setMyCommands', commands=index.COMMANDS)
    threading.Thread(target=poll, daemon=True).start()
else:
    print('No BOT_TOKEN: the shop works, Telegram is off.')
index.app.run(port=5001, threaded=True)
