// 地図の壊れ方を比べるための文: 体の当たりと見た目に要る所だけ（叩いた回数・弾の当たった回数・建物の傷みの途中はホストだけが使う）
const r3 = (v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
export function worldText(o, unpack) {
  const add = o.add ? unpack(o.add).map(b => [b.id, b.alive ? 1 : 0, r3(b.x0), r3(b.y0), r3(b.z0), r3(b.x1), r3(b.y1), r3(b.z1), b.mat, b.kind, b.walk ? 1 : 0, b.opaque ? 1 : 0]) : [];
  return { add, dead: o.dead || [], dmg: (o.dmg || []).filter(r => r[1]), decos: o.decos || [], ramps: o.ramps || [], cyls: o.cyls || [], blds: (o.blds || []).filter(r => r[2]).map(r => [r[0], r[2]]), wires: (o.wires || []).map(r => r[0]), fallen: o.fallen ? unpack(o.fallen).length : 0, cars: (o.cars || []).filter(r => r[2]).map(r => [r[0], r[2]]) };
}
