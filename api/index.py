import os, re, math, json, time, secrets, base64, smtplib, requests
from email.message import EmailMessage
from flask import Flask, request, jsonify, abort, Response
from sqlalchemy import create_engine, text
from sqlalchemy.pool import NullPool

E = os.environ.get
BOT, ADMIN, SECRET = E('BOT_TOKEN'), E('ADMIN_CHAT_ID', ''), os.environ['WEBHOOK_SECRET']
MAIL = E('SHOP_EMAIL', 'zedluxeboutique@gmail.com')
if E('VERCEL') and not E('DATABASE_URL'): raise RuntimeError('Set DATABASE_URL')
db = create_engine(E('DATABASE_URL', 'sqlite:///shop.db').replace('postgres://', 'postgresql://', 1), poolclass=NullPool)
app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 4 * 1024 * 1024

def run(sql, **p):
    with db.begin() as c:
        r = c.execute(text(sql), p)
        return r.fetchall() if r.returns_rows else []
def put(kind, id, data):
    run('INSERT INTO doc VALUES(:k,:i,:d) ON CONFLICT(kind,id) DO UPDATE SET data=:d', k=kind, i=str(id), d=json.dumps(data))
def get(kind, id):
    r = run('SELECT data FROM doc WHERE kind=:k AND id=:i', k=kind, i=str(id))
    return json.loads(r[0][0]) if r else None
def every(kind):
    return [json.loads(r[0]) for r in run('SELECT data FROM doc WHERE kind=:k ORDER BY id', k=kind)]

run('CREATE TABLE IF NOT EXISTS doc(kind TEXT, id TEXT, data TEXT, PRIMARY KEY(kind,id))')
if not get('meta', 'seeded'):
    for p in json.load(open(os.path.join(os.path.dirname(__file__), 'seed.json'))):
        put('product', p['id'], p)
    put('meta', 'seeded', True)

def tg(method, files=None, **data):
    if not BOT: return {}
    try:
        kw = {'data': data, 'files': files} if files else {'json': data}
        return requests.post(f'https://api.telegram.org/bot{BOT}/{method}', timeout=15, **kw).json()
    except Exception as e:
        app.logger.warning('telegram %s failed: %s', method, type(e).__name__)
        return {}

def email(subject, body):
    if not E('SMTP_PASS'): return
    try:
        m = EmailMessage()
        m['Subject'], m['From'], m['To'] = subject, MAIL, MAIL
        m.set_content(body)
        with smtplib.SMTP_SSL('smtp.gmail.com', 465, timeout=15, context=ssl.create_default_context()) as s:
            s.login(MAIL, E('SMTP_PASS'))
            s.send_message(m)
    except Exception as e:
        app.logger.warning('email failed: %s', e)

def notify(subject, body, **extra):
    tg('sendMessage', chat_id=ADMIN, text=f'{subject}\n{body}'[:4000], **extra)
    email(subject, body)

@app.before_request
def limit():
    path = request.path
    if request.method != 'POST' or path == '/api/telegram': return
    ip = request.headers.get('X-Real-IP') or request.remote_addr or ''
    kind = 'order' if path.startswith('/api/orders') else 'other'
    key, now = f'{ip}:{kind}', time.time()
    seen = [t for t in (get('rate', key) or []) if t > now - 60]
    if len(seen) >= (6 if kind == 'order' else 15): return {'error': 'Too many requests. Wait a minute.'}, 429
    put('rate', key, seen + [now])

def body():
    d = request.get_json(silent=True)
    return d if isinstance(d, dict) else {}
def rows(v): return [i for i in v if isinstance(i, dict)] if isinstance(v, list) else []
def clean(v, n=200): return str(v or '').strip()[:n]

@app.get('/api/products')
def products():
    photos = {}
    for key, data in run("SELECT id, data FROM doc WHERE kind='photo' ORDER BY id"):
        photos.setdefault(key.rsplit('-', 1)[0], []).append(json.loads(data))
    out = []
    for p in every('product'):
        pics = photos.get(str(p['id'])) or ([p['image']] if p.get('image') else [])
        if pics: out.append({**p, 'images': pics, 'image': pics[0]})
    return jsonify(out)

@app.get('/api/img/<id>')
def img(id):
    d = get('img', id) or abort(404)
    return Response(base64.b64decode(d), mimetype='image/jpeg', headers={'Cache-Control': 'public, max-age=31536000, immutable'})

@app.post('/api/checkout')
def checkout():
    items = ', '.join(f"{clean(i.get('qty'),3)}x {clean(i.get('name'),60)}" for i in rows(body().get('items'))[:20])
    notify('🛒 A customer is checking out', items)
    return {}

@app.post('/api/orders')
def order():
    d, catalog, items = body(), {str(p['id']): p for p in every('product')}, []
    for i in rows(d.get('items'))[:30]:
        p, q = catalog.get(str(i.get('id'))), i.get('qty')
        if not p or not isinstance(q, int) or not 0 < q <= 500 or i.get('size') not in (p['sizes'] or ['One Size']):
            return {'error': 'An item in your bag changed. Remove it and add it again.'}, 400
        items.append({'id': str(p['id']), 'name': p['name'], 'size': clean(i.get('size'), 20), 'qty': q, 'price': p['price'], 'wholesale': p.get('wholesale', 0), 'minqty': p.get('minqty', 0)})
    for i in items:
        bulk, least = i.pop('wholesale'), i.pop('minqty')
        if bulk and least > 1 and sum(x['qty'] for x in items if x['id'] == i['id']) >= least:
            i['price'] = bulk
    for i in items:
        if i['size'] in catalog[i['id']].get('out', []):
            return {'error': f"{i['name']} ({i['size']}) is sold out. Remove it from your bag."}, 400
    f = {k: clean(d.get(k)) for k in ('customerName', 'phone', 'city', 'directions', 'paymentMethod')}
    if not items or not all(f.values()) or not re.fullmatch(r'\+260[79]\d{8}', f['phone']): return {'error': 'Missing order details.'}, 400
    fee = (get('meta', 'fees') or {}).get(f['city'])
    o = {**f, 'deliveryFee': fee, 'id': 'ZLX-' + secrets.token_hex(3).upper(), 'key': secrets.token_urlsafe(16), 'items': items,
         'total': sum(i['price'] * i['qty'] for i in items) + (fee or 0), 'status': 'Pending Verification', 'createdAt': time.strftime('%H:%M', time.gmtime(time.time() + 7200))}
    put('order', o['id'], o)
    notify(f"🛍 New order {o['id']} — K{o['total']}", summary(o), reply_markup=buttons(o['id']))
    return jsonify(o)

def summary(o):
    lines = '\n'.join(f"{i['qty']}x {i['name']} ({i['size']})" for i in o['items'])
    fee = o.get('deliveryFee')
    lines += '\nDelivery: ' + ('not set, confirm with customer' if fee is None else f'K{fee:g}')
    return f"{lines}\n{o['customerName']} {o['phone']}\n{o['city']}: {o['directions']}\n{o['paymentMethod']} — {o['status']}"

NEXT = {'Pending Verification': ('Payment Approved', 'Payment Rejected'), 'Payment Rejected': ('Payment Approved',),
        'Payment Approved': ('Dispatched', 'Payment Rejected'), 'Dispatched': ('Delivered',)}
CITIES = ['Lusaka', 'Kitwe', 'Ndola', 'Livingstone', 'Kabwe', 'Chingola', 'Mufulira', 'Chipata']

def buttons(ref):
    steps = NEXT.get((get('order', ref) or {}).get('status'), ())
    return {'inline_keyboard': [[{'text': s, 'callback_data': f'{ref}|{s}'} for s in steps]] if steps else []}

@app.get('/api/fees')
def delivery_fees(): return jsonify(get('meta', 'fees') or {})

def owned(ref):
    o = get('order', ref)
    if not o or not secrets.compare_digest(o['key'].encode(), (request.headers.get('X-Order-Key') or request.form.get('key', '')).encode()): abort(404)
    return o

@app.get('/api/orders/<ref>')
def status(ref): return {'status': owned(ref)['status']}

@app.post('/api/orders/<ref>/proof')
def proof(ref):
    o, f = owned(ref), request.files.get('file')
    head = f.stream.read(12) if f else b''
    if not (head.startswith((b'\xff\xd8\xff', b'\x89PNG')) or head[8:12] == b'WEBP'): abort(400)
    f.stream.seek(0)
    if o['status'] == 'Payment Rejected':
        o['status'] = 'Pending Verification'
        put('order', ref, o)
    r = tg('sendPhoto', files={'photo': (f.filename, f.stream, f.mimetype)}, chat_id=ADMIN,
           caption=f"Payment proof {ref} — K{o['total']}. Check your mobile money balance before approving.",
           reply_markup=json.dumps(buttons(ref)))
    if not r.get('ok'): return {'error': 'Upload failed. Try again.'}, 502
    email(f'Payment proof for {ref}', 'Screenshot sent to Telegram.')
    return {}

def say(sid, sender, msg):
    n = time.time_ns()
    put('msg', f'{sid}-{n}', {'id': str(n), 'sender': sender, 'text': msg,
        'time': time.strftime('%H:%M', time.gmtime(time.time() + 7200))})

@app.route('/api/chat/<sid>', methods=['GET', 'POST'])
def chat(sid):
    if not re.fullmatch(r'[A-Za-z0-9]{20,64}', sid): abort(400)
    if request.method == 'POST':
        msg = clean(body().get('text'), 350)
        if msg:
            say(sid, 'buyer', msg)
            notify('💬 Customer message (reply to this to answer)', f'{msg}\nchat:{sid}')
    found = run("SELECT data FROM doc WHERE kind='msg' AND id LIKE :p ORDER BY id", p=sid + '-%')
    return jsonify([json.loads(r[0]) for r in found])

HELP = ('/products\n/orders\n/order ref\n/add name | price | category | S,M,L\n/set id field value\n'
        '/del id\nSend a photo with caption: /photo id\nReply to a customer message to answer it.')

def command(m):
    t = (m.get('text') or m.get('caption') or '').strip()
    cmd, _, arg = t.partition(' ')
    ref = m.get('reply_to_message', {}).get('text', '')
    if ref.startswith('💬') and 'chat:' in ref and t:
        say(ref.rsplit('chat:', 1)[1].strip(), 'seller', t); return 'Sent.'
    if cmd == '/products': return '\n'.join(f"{p['id']}. {p['name']} — K{p['price']}" for p in every('product')) or 'None'
    if cmd == '/orders': return '\n'.join(f"{o['id']} K{o['total']} {o['status']}" for o in every('order')[-20:]) or 'None'
    if cmd == '/order':
        o = get('order', arg.strip().upper())
        if not o: return 'No such order.'
        tg('sendMessage', chat_id=ADMIN, text=summary(o), reply_markup=buttons(o['id']))
        return o['id']
    group = m.get('media_group_id')
    if m.get('photo'):
        pid = arg.strip() if cmd == '/photo' else group and get('album', group)
        if not pid or not get('product', pid): return 'Send photos with caption: /photo id'
        if group: put('album', group, pid)
        count = run("SELECT COUNT(*) FROM doc WHERE kind='photo' AND id LIKE :p", p=f'{pid}-%')[0][0]
        if count >= 20: return 'This product already has 20 photos. /clearphotos id to start again.'
        path = tg('getFile', file_id=m['photo'][-1]['file_id'])['result']['file_path']
        raw = requests.get(f'https://api.telegram.org/file/bot{BOT}/{path}', timeout=20).content
        key = secrets.token_hex(8)
        put('img', key, base64.b64encode(raw).decode())
        put('photo', f'{pid}-{time.time_ns()}', f'/api/img/{key}')
        return f'Photo {count + 1}/20 saved.'
    if cmd == '/add':
        name, price, cat, sizes = [x.strip() for x in arg.split('|')]
        if not 0 < len(cat) <= 30: return 'Add a short category name.'
        if not (math.isfinite(float(price)) and float(price) > 0 and name): return 'Check the name and price.'
        id = int(time.time())
        put('product', id, {'id': id, 'name': name, 'price': float(price), 'category': cat,
            'sizes': [s.strip() for s in sizes.split(',') if s.strip()] or ['One Size'], 'description': '', 'image': '', 'badge': '', 'wholesale': 0, 'minqty': 0})
        return f'Added as {id}. It shows in the shop once it has a photo. Now send its photo with caption /photo {id}'
    if cmd in ('/set', '/del', '/clearphotos'):
        id, _, rest = arg.partition(' ')
        p = get('product', id)
        if not p: return 'No such product.'
        p = {'wholesale': 0, 'minqty': 0, **p}
        if cmd == '/del':
            run("DELETE FROM doc WHERE kind='product' AND id=:i", i=id); return 'Deleted.'
        if cmd == '/clearphotos':
            for (key,) in run("SELECT id FROM doc WHERE kind='photo' AND id LIKE :p", p=f'{id}-%'):
                url = get('photo', key)
                run("DELETE FROM doc WHERE (kind='img' AND id=:i) OR (kind='photo' AND id=:k)", i=url.rsplit('/', 1)[1], k=key)
            return 'Photos removed.'
        else:
            field, _, val = rest.partition(' ')
            if field not in p or field == 'id': return 'Fields: ' + ', '.join(k for k in p if k != 'id')
            if field == 'price' and not (math.isfinite(float(val)) and float(val) > 0): return 'Invalid price.'
            if field == 'category' and not 0 < len(val) <= 30: return 'Invalid category.'
            if field == 'wholesale' and not (math.isfinite(float(val)) and float(val) >= 0): return 'Invalid price.'
            if field == 'minqty' and not val.isdigit(): return 'Use a whole number.'
            if field == 'image' and not val.startswith(('https://', '/api/img/')): return 'Use an https link.'
            p[field] = int(val) if field == 'minqty' else float(val) if field in ('price', 'wholesale') else [s.strip() for s in val.split(',') if s.strip()] or ['One Size'] if field == 'sizes' else val
        put('product', id, p); return 'Saved.'
    return HELP

# ---- tap-through admin menu ----
FIELDS = {'name': 'name', 'price': 'price', 'wholesale': 'bulk price (0 turns it off)', 'minqty': 'number of pieces for the bulk price',
          'sizes': 'sizes, separated by commas', 'category': 'category', 'description': 'description', 'badge': 'badge'}
COMMANDS = [{'command': 'menu', 'description': 'Open the shop menu'}, {'command': 'products', 'description': 'Edit products'}]

def show(msg, *rows):
    extra = {'reply_markup': {'inline_keyboard': [[{'text': t, 'callback_data': d} for t, d in r] for r in rows]}} if rows else {}
    tg('sendMessage', chat_id=ADMIN, text=msg[:4000], **extra)

def state(value=None): put('meta', 'state', value)

def menu():
    state()
    show('What would you like to do?', [('📦 Products', 'l|0'), ('➕ Add product', 'n')], [('🧾 Orders', 'o'), ('🚚 Delivery fees', 'f')])

def listing(page):
    state()
    items = every('product')
    nav = ([('◀ Previous', f'l|{page - 1}')] if page else []) + ([('Next ▶', f'l|{page + 1}')] if len(items) > (page + 1) * 8 else [])
    rows = [[(f"{p['name'][:40]} — K{p['price']:g}", f"p|{p['id']}")] for p in items[page * 8:(page + 1) * 8]]
    show('Tap a product to edit it.', *rows, *([nav] if nav else []), [('⬅ Menu', 'm')])

def card(id):
    state()
    p = get('product', id)
    if not p: return listing(0)
    n = run("SELECT COUNT(*) FROM doc WHERE kind='photo' AND id LIKE :p", p=f'{id}-%')[0][0]
    bulk = f"K{p['wholesale']:g} from {p.get('minqty', 0)} pieces" if p.get('wholesale') else 'off'
    show(f"{p['name']}\nPrice: K{p['price']:g}\nBulk price: {bulk}\nCategory: {p['category']}\nSizes: {', '.join(p['sizes'])}\n"
         f"Sold out: {', '.join(x for x in p['sizes'] if x in p.get('out', [])) or 'nothing'}\nBadge: {p.get('badge') or 'none'}\nPhotos uploaded: {n}/20\n\n{p.get('description', '')}",
         [('✏️ Name', f'e|{id}|name'), ('💰 Price', f'e|{id}|price')],
         [('📉 Bulk price', f'e|{id}|wholesale'), ('🔢 Bulk quantity', f'e|{id}|minqty')],
         [('📏 Sizes', f'e|{id}|sizes'), ('🗂 Category', f'e|{id}|category')],
         [('📝 Description', f'e|{id}|description'), ('🏷 Badge', f'e|{id}|badge')],
         [('📷 Add photos', f'ph|{id}'), ('🧹 Clear photos', f'cp|{id}')],
         [('📦 Stock', f'st|{id}')],
         [('❌ Delete product', f'd|{id}')], [('⬅ Products', 'l|0')])

def stock(id):
    p = get('product', id)
    if not p: return listing(0)
    out = p.get('out', [])
    rows = [[(f"{'❌ Sold out' if z in out else '✅ Available'} · {z}", f'tg|{id}|{n}')] for n, z in enumerate(p['sizes'])]
    show(f"{p['name']}: tap a size to switch it.", *rows,
         [('Mark all sold out', f'all|{id}|1'), ('All available', f'all|{id}|0')], [('⬅ Back', f'p|{id}')])

def set_stock(act, arg):
    id, value = arg.split('|')
    p = get('product', id)
    if not p: return listing(0)
    if act == 'all': out = list(p['sizes']) if value == '1' else []
    else:
        size = p['sizes'][int(value)]
        out = [z for z in p.get('out', []) if z != size] + ([] if size in p.get('out', []) else [size])
    put('product', id, {**p, 'out': out})
    stock(id)

def fee_menu():
    state()
    fees = get('meta', 'fees') or {}
    show('Tap a town to set its delivery fee.',
         *[[(f"{c}: {'not set' if c not in fees else f'K{fees[c]:g}'}", f'fc|{n}')] for n, c in enumerate(CITIES)], [('⬅ Menu', 'm')])

def categories():
    names = sorted({p['category'] for p in every('product')} | {'Clothing', 'Shoes', 'Accessories'})
    return [[(c, f'c|{c}')] for c in names if len(f'c|{c}'.encode()) <= 64]

def prompt(st):
    state(st)
    field = st.get('field') or st['step']
    rows = categories() if field == 'category' else [[('Remove badge', 'c|')]] if field == 'badge' else []
    back = f"p|{st['id']}" if 'id' in st else 'm'
    show(f"Send the {FIELDS[field]}." + (' Tap one or type a new one.' if field == 'category' else ''), *rows, [('✖ Cancel', back)])

def ask_photos(id):
    state({'step': 'photos', 'id': id})
    show('Now send the photos (no caption needed). Tap Done when finished.', [('✅ Done', f'p|{id}')])

def feed(value):
    st = get('meta', 'state')
    if not st or st['step'] == 'photos': return menu()
    if st['step'] == 'fee':
        try: fee = float(value)
        except ValueError: fee = -1
        if not (math.isfinite(fee) and fee >= 0): return show('Send a number, for example 50. Send 0 for free delivery.')
        put('meta', 'fees', {**(get('meta', 'fees') or {}), st['city']: fee})
        return fee_menu()
    if st['step'] == 'edit':
        out = command({'text': f"/set {st['id']} {st['field']} {value}"})
        if out != 'Saved.': return show(f'{out} Try again.', [('✖ Cancel', f"p|{st['id']}")])
        show('✅ Saved.')
        return card(st['id'])
    step, data = st['step'], st.get('data', {})
    value = value.strip().replace('|', '/')
    if step == 'price':
        try: ok = math.isfinite(float(value)) and float(value) > 0
        except ValueError: ok = False
        if not ok: return show('Send the price as a number, for example 450.')
    if not value or (step == 'category' and len(value) > 30): return show('Please send a shorter value.' if value else 'Please type a value.')
    data[step] = value
    order = ['name', 'price', 'category', 'sizes']
    if step != 'sizes': return prompt({'step': order[order.index(step) + 1], 'data': data})
    out = command({'text': '/add ' + ' | '.join(data[k] for k in order)})
    if not out.startswith('Added as'): return show(out)
    show('✅ Product created.')
    ask_photos(out.split()[2].rstrip('.'))

def tap(data):
    act, _, arg = data.partition('|')
    if act == 'm': menu()
    elif act == 'l': listing(int(arg))
    elif act == 'p': card(arg)
    elif act == 'e':
        id, field = arg.split('|')
        prompt({'step': 'edit', 'id': id, 'field': field})
    elif act == 'c': feed(arg)
    elif act == 'n': prompt({'step': 'name', 'data': {}})
    elif act == 'ph': ask_photos(arg)
    elif act in ('cp', 'd'):
        what = 'remove all uploaded photos' if act == 'cp' else 'delete this product'
        show(f'Are you sure you want to {what}?', [('Yes', f'{act}!|{arg}'), ('No', f'p|{arg}')])
    elif act == 'cp!':
        show(command({'text': f'/clearphotos {arg}'}))
        card(arg)
    elif act == 'd!':
        show(command({'text': f'/del {arg}'}))
        listing(0)
    elif act == 'st': stock(arg)
    elif act in ('tg', 'all'): set_stock(act, arg)
    elif act == 'f': fee_menu()
    elif act == 'fc':
        city = CITIES[int(arg)]
        state({'step': 'fee', 'city': city})
        show(f'Send the delivery fee for {city} in kwacha (0 for free).', [('✖ Cancel', 'f')])
    elif act == 'o':
        rows = [[(f"{o['id']} · K{o['total']:g} · {o['status']}", f"ov|{o['id']}")] for o in every('order')[-10:]]
        show('Recent orders' if rows else 'No orders yet.', *rows, [('⬅ Menu', 'm')])
    elif act == 'ov' and (o := get('order', arg)):
        tg('sendMessage', chat_id=ADMIN, text=summary(o), reply_markup=buttons(arg))

def ui(m):
    """Handle a message for the menu. False means: let the typed commands deal with it."""
    t = (m.get('text') or '').strip()
    if m.get('reply_to_message', {}).get('text', '').startswith('💬'): return False
    if t in ('/start', '/menu'): menu()
    elif t == '/products': listing(0)
    elif t.startswith('/'):
        state()
        return False
    else:
        st = get('meta', 'state')
        if m.get('photo'):
            if not st or st['step'] != 'photos' or m.get('caption'): return False
            show(command({'text': f"/photo {st['id']}", 'photo': m['photo']}), [('✅ Done', f"p|{st['id']}")])
        elif st and t: feed(t)
        else: menu()
    return True

@app.post('/api/telegram')
def telegram():
    if not secrets.compare_digest(request.headers.get('X-Telegram-Bot-Api-Secret-Token', '').encode(), SECRET.encode()): abort(403)
    u = body()
    if q := u.get('callback_query'):
        if str(q['from']['id']) == ADMIN:
            if not q['data'].startswith('ZLX-'):
                tap(q['data'])
                tg('answerCallbackQuery', callback_query_id=q['id'])
                return {}
            ref, s = q['data'].split('|')
            o = get('order', ref)
            if o and s in NEXT.get(o['status'], ()):
                put('order', ref, {**o, 'status': s})
                tg('sendMessage', chat_id=ADMIN, text=f'{ref}: {s}', reply_markup=buttons(ref))
            else:
                tg('sendMessage', chat_id=ADMIN, text=f"{ref} is '{o['status']}', so it can't be marked {s}." if o else f'{ref} no longer exists.')
        tg('answerCallbackQuery', callback_query_id=q['id'])
    elif m := u.get('message'):
        chat_id = str(m['chat']['id'])
        if chat_id != ADMIN:
            if not ADMIN: tg('sendMessage', chat_id=chat_id, text=f'Your chat ID: {chat_id}')
            return {}
        try:
            if ui(m): return {}
            out = command(m)
        except Exception:
            app.logger.exception('bot command failed')
            out = 'That did not work. Send /menu to start again.'
        tg('sendMessage', chat_id=ADMIN, text=out[:4000])
    return {}

@app.get('/api/setup')
def setup():
    if not secrets.compare_digest(request.args.get('secret', '').encode(), SECRET.encode()): abort(403)
    tg('setMyCommands', commands=COMMANDS)
    return tg('setWebhook', url=E('PUBLIC_URL', '').rstrip('/') + '/api/telegram', secret_token=SECRET, max_connections=1)
