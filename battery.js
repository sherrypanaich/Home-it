// Battery care for the laptop. A laptop that stays plugged in at 100% wears its battery fastest. Lenovo laptops have
// a "conservation mode" that stops charging at about 60%; this reads it, and switches it when it is allowed to.
//
//   view()      { has, percent, status, care: 'on' | 'off' | '' (this laptop has no such switch), canSet, cmd }
//   set(on)     writes the switch. It belongs to root, so the first time it has to be allowed once on the laptop:
//               `cmd` is that one command (it also keeps the setting across restarts).
//
// Nothing here runs anything as root. Under tests it looks at BATTERY_DIR and CARE_FILE instead of the real laptop.
'use strict';
const fs = require('fs');
const path = require('path');

module.exports = function battery({ SYS = process.env.BATTERY_DIR || (process.env.NODE_TEST_CONTEXT ? '/nonexistent-battery' : '/sys/class/power_supply'),
  CARE = process.env.CARE_FILE || (process.env.NODE_TEST_CONTEXT ? '' : findCare()) } = {}) {
  const read = f => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return ''; } };
  function bat() {
    let names = []; try { names = fs.readdirSync(SYS).filter(n => /^BAT/i.test(n)); } catch {}
    for (const n of names) { const pct = +read(path.join(SYS, n, 'capacity')); if (Number.isFinite(pct) && read(path.join(SYS, n, 'capacity')) !== '') return { percent: pct, status: read(path.join(SYS, n, 'status')) }; }
    return null;
  }
  const canSet = () => { if (!CARE) return false; try { fs.accessSync(CARE, fs.constants.W_OK); return true; } catch { return false; } };
  // One line for the laptop's terminal: sets it now, keeps it after a restart, and lets Home it switch it from then on.
  const cmd = () => CARE ? `printf 'w ${CARE} - - - - 1\\nz ${CARE} 0664 root ${groupName()} - -\\n' | sudo tee /etc/tmpfiles.d/home-it-battery.conf >/dev/null && sudo systemd-tmpfiles --create /etc/tmpfiles.d/home-it-battery.conf` : '';
  function view() {
    const b = bat(), v = CARE ? read(CARE) : '';
    return { has: !!b, percent: b ? b.percent : null, status: b ? b.status : '', care: v === '1' ? 'on' : v === '0' ? 'off' : '', canSet: canSet(), cmd: CARE && !canSet() ? cmd() : '' };
  }
  function set(on) {
    if (!CARE || read(CARE) === '') throw Object.assign(new Error('This laptop has no battery care switch Home it can use.'), { status: 400 });
    try { fs.writeFileSync(CARE, on ? '1' : '0'); }
    catch { throw Object.assign(new Error('The laptop has to allow this once. Run the one command shown, then try again.'), { status: 403 }); }
    return view();
  }
  return { view, set };
};
function groupName() { try { return require('os').userInfo().username; } catch { return 'users'; } }
// Lenovo (ideapad_acpi): /sys/bus/platform/drivers/ideapad_acpi/VPC2004:00/conservation_mode
function findCare() {
  const dir = '/sys/bus/platform/drivers/ideapad_acpi';
  try { for (const n of fs.readdirSync(dir)) { const f = path.join(dir, n, 'conservation_mode'); if (fs.existsSync(f)) return f; } } catch {}
  return '';
}
