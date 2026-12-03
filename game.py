#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Country War - نسخه اولیه
بازی استراتژیک با ۲۰ کشور خیالی
هر کشور ۵ ایالت دارد
"""

import random
import time
import os
from dataclasses import dataclass, field
from typing import List, Dict, Optional

# ==================== داده‌های پایه ====================

COUNTRY_NAMES = [
    "آلتاریا", "برونیا", "کالِرا", "دراکوسا", "الِویا",
    "فورنِس", "گالِند", "هلیوس", "ایزورا", "جاوِرا",
    "کایروس", "لومینار", "مِریدیا", "نِروسا", "اُریون",
    "پِلاریس", "کوِنترا", "رِیوا", "سولاریس", "وِسپرا"
]

# نقشه همسایگی ساده (ایندکس کشورها)
# هر کشور با چند کشور همسایه است
NEIGHBORS = {
    0: [1, 2, 5],
    1: [0, 2, 3, 6],
    2: [0, 1, 3, 4, 7],
    3: [1, 2, 4, 8],
    4: [2, 3, 9],
    5: [0, 6, 10],
    6: [1, 5, 7, 11],
    7: [2, 6, 8, 12],
    8: [3, 7, 9, 13],
    9: [4, 8, 14],
    10: [5, 11, 15],
    11: [6, 10, 12, 16],
    12: [7, 11, 13, 17],
    13: [8, 12, 14, 18],
    14: [9, 13, 19],
    15: [10, 16],
    16: [11, 15, 17],
    17: [12, 16, 18],
    18: [13, 17, 19],
    19: [14, 18],
}

BUILDING_TYPES = {
    "mine": {
        "name": "معدن",
        "cost": 800,
        "income": 120,
        "desc": "درآمد پایدار از منابع خام"
    },
    "refinery": {
        "name": "پالایشگاه",
        "cost": 1500,
        "income": 250,
        "desc": "تبدیل منابع به درآمد بیشتر"
    },
    "factory": {
        "name": "کارخانه",
        "cost": 2200,
        "income": 180,
        "desc": "تولید صنعتی و کمی قدرت نظامی"
    },
    "power": {
        "name": "نیروگاه",
        "cost": 1100,
        "income": 90,
        "desc": "پشتیبانی از ساختمان‌های دیگر"
    },
}

UNIT_TYPES = {
    "tank": {
        "name": "تانک",
        "cost": 600,
        "attack": 40,
        "defense": 50,
        "type": "ground",
        "desc": "حمله زمینی (فقط همسایه‌ها)"
    },
    "fighter": {
        "name": "جنگنده",
        "cost": 900,
        "attack": 55,
        "defense": 30,
        "type": "air",
        "desc": "حمله هوایی (تقریباً همه جا)"
    },
    "missile": {
        "name": "موشک",
        "cost": 1400,
        "attack": 90,
        "defense": 10,
        "type": "missile",
        "desc": "حمله دوربرد قدرتمند"
    },
}


@dataclass
class State:
    name: str
    owner_id: int
    buildings: Dict[str, int] = field(default_factory=dict)  # type -> count
    troops: Dict[str, int] = field(default_factory=dict)     # unit_type -> count

    def income(self) -> int:
        total = 50  # درآمد پایه هر ایالت
        for btype, count in self.buildings.items():
            if btype in BUILDING_TYPES:
                total += BUILDING_TYPES[btype]["income"] * count
        return total

    def military_power(self) -> int:
        power = 0
        for utype, count in self.troops.items():
            if utype in UNIT_TYPES:
                power += (UNIT_TYPES[utype]["attack"] + UNIT_TYPES[utype]["defense"]) // 2 * count
        return power


@dataclass
class Country:
    id: int
    original_name: str
    name: str
    is_player: bool = False
    money: int = 5000
    states: List[State] = field(default_factory=list)

    def total_income(self) -> int:
        return sum(s.income() for s in self.states)

    def total_military(self) -> int:
        return sum(s.military_power() for s in self.states)

    def total_troops(self) -> Dict[str, int]:
        total = {}
        for s in self.states:
            for utype, count in s.troops.items():
                total[utype] = total.get(utype, 0) + count
        return total

    def num_states(self) -> int:
        return len(self.states)


class Game:
    def __init__(self):
        self.countries: List[Country] = []
        self.player_id: Optional[int] = None
        self.turn = 1
        self.running = True
        self._init_world()

    def _init_world(self):
        """ساخت ۲۰ کشور و ۵ ایالت برای هر کدام"""
        state_names_base = ["شمال", "جنوب", "شرق", "غرب", "مرکزی"]

        for i, name in enumerate(COUNTRY_NAMES):
            states = []
            for j, sname in enumerate(state_names_base):
                state = State(
                    name=f"{sname}",
                    owner_id=i,
                    buildings={},
                    troops={}
                )
                # کمی ساختمان اولیه تصادفی برای AIها
                if random.random() < 0.4:
                    state.buildings["mine"] = 1
                if random.random() < 0.2:
                    state.buildings["refinery"] = 1
                states.append(state)

            country = Country(
                id=i,
                original_name=name,
                name=name,
                is_player=False,
                money=random.randint(4000, 7000),
                states=states
            )
            self.countries.append(country)

    def clear_screen(self):
        os.system('cls' if os.name == 'nt' else 'clear')

    def print_header(self):
        print("=" * 60)
        print("          ⚔  COUNTRY WAR - نسخه اولیه  ⚔")
        print("=" * 60)
        print(f"نوبت: {self.turn}")
        print()

    def select_country(self):
        self.clear_screen()
        self.print_header()
        print("کشورهای موجود:\n")

        for i, c in enumerate(self.countries):
            print(f"  [{i+1:2d}] {c.original_name}")

        print()
        while True:
            try:
                choice = int(input("شماره کشور مورد نظرت رو وارد کن (۱ تا ۲۰): "))
                if 1 <= choice <= 20:
                    self.player_id = choice - 1
                    break
                print("عدد بین ۱ تا ۲۰ وارد کن.")
            except ValueError:
                print("لطفاً عدد وارد کن.")

        player = self.countries[self.player_id]
        player.is_player = True

        custom_name = input(f"\nاسم دلخواهت برای کشور «{player.original_name}» چیه؟ (خالی = همون اسم): ").strip()
        if custom_name:
            player.name = custom_name

        player.money = 5500  # پول اولیه بازیکن کمی بیشتر
        print(f"\n✅ کشور «{player.name}» با موفقیت انتخاب شد!")
        print(f"💰 پول اولیه: {player.money}")
        time.sleep(1.5)

    def show_status(self):
        player = self.countries[self.player_id]
        print(f"🏛  کشور: {player.name}")
        print(f"💰 پول: {player.money}")
        print(f"📈 درآمد هر نوبت: {player.total_income()}")
        print(f"⚔  قدرت نظامی کل: {player.total_military()}")
        print(f"🗺  تعداد ایالت‌ها: {player.num_states()}")
        print()

        print("ایالت‌ها:")
        for i, state in enumerate(player.states):
            buildings_str = ", ".join(
                f"{BUILDING_TYPES[b]['name']}×{c}" for b, c in state.buildings.items() if c > 0
            ) or "هیچ"
            troops_str = ", ".join(
                f"{UNIT_TYPES[u]['name']}×{c}" for u, c in state.troops.items() if c > 0
            ) or "هیچ"
            print(f"  [{i+1}] {state.name} | درآمد: {state.income()} | ساختمان: {buildings_str} | نیرو: {troops_str}")
        print()

    def show_neighbors(self):
        player = self.countries[self.player_id]
        print("کشورهای همسایه:")
        for nid in NEIGHBORS.get(self.player_id, []):
            neighbor = self.countries[nid]
            if neighbor.num_states() == 0:
                continue
            print(f"  • {neighbor.name} (قدرت نظامی: {neighbor.total_military()} | ایالت: {neighbor.num_states()})")
        print()

    def build_menu(self):
        player = self.countries[self.player_id]
        self.clear_screen()
        self.print_header()
        self.show_status()

        print("—— ساخت ساختمان ——")
        print("کدام ایالت؟")
        for i, state in enumerate(player.states):
            print(f"  [{i+1}] {state.name}")

        try:
            sidx = int(input("\nشماره ایالت: ")) - 1
            if not (0 <= sidx < len(player.states)):
                print("ایالت نامعتبر")
                time.sleep(1)
                return
        except ValueError:
            return

        state = player.states[sidx]
        print(f"\nساختمان‌های قابل ساخت در {state.name}:")
        for key, info in BUILDING_TYPES.items():
            print(f"  [{key}] {info['name']} - قیمت: {info['cost']} | درآمد: +{info['income']} | {info['desc']}")

        btype = input("\nنوع ساختمان (mine/refinery/factory/power): ").strip().lower()
        if btype not in BUILDING_TYPES:
            print("نوع نامعتبر")
            time.sleep(1)
            return

        cost = BUILDING_TYPES[btype]["cost"]
        if player.money < cost:
            print("❌ پول کافی نداری!")
            time.sleep(1.2)
            return

        player.money -= cost
        state.buildings[btype] = state.buildings.get(btype, 0) + 1
        print(f"✅ یک {BUILDING_TYPES[btype]['name']} در {state.name} ساخته شد.")
        time.sleep(1.2)

    def train_menu(self):
        player = self.countries[self.player_id]
        self.clear_screen()
        self.print_header()
        self.show_status()

        print("—— آموزش نیرو ——")
        print("کدام ایالت؟")
        for i, state in enumerate(player.states):
            print(f"  [{i+1}] {state.name}")

        try:
            sidx = int(input("\nشماره ایالت: ")) - 1
            if not (0 <= sidx < len(player.states)):
                print("ایالت نامعتبر")
                time.sleep(1)
                return
        except ValueError:
            return

        state = player.states[sidx]
        print(f"\nنیروهای قابل آموزش:")
        for key, info in UNIT_TYPES.items():
            print(f"  [{key}] {info['name']} - قیمت: {info['cost']} | حمله: {info['attack']} | دفاع: {info['defense']} | {info['desc']}")

        utype = input("\nنوع نیرو (tank/fighter/missile): ").strip().lower()
        if utype not in UNIT_TYPES:
            print("نوع نامعتبر")
            time.sleep(1)
            return

        try:
            count = int(input("تعداد: "))
            if count <= 0:
                return
        except ValueError:
            return

        cost = UNIT_TYPES[utype]["cost"] * count
        if player.money < cost:
            print("❌ پول کافی نداری!")
            time.sleep(1.2)
            return

        player.money -= cost
        state.troops[utype] = state.troops.get(utype, 0) + count
        print(f"✅ {count} عدد {UNIT_TYPES[utype]['name']} آموزش داده شد.")
        time.sleep(1.2)

    def attack_menu(self):
        player = self.countries[self.player_id]
        self.clear_screen()
        self.print_header()
        self.show_status()
        self.show_neighbors()

        # فقط همسایه‌های زنده
        valid_neighbors = [nid for nid in NEIGHBORS.get(self.player_id, []) if self.countries[nid].num_states() > 0]
        if not valid_neighbors:
            print("هیچ همسایه زنده‌ای نداری!")
            time.sleep(1.5)
            return

        print("به کدام کشور حمله می‌کنی؟")
        for nid in valid_neighbors:
            c = self.countries[nid]
            print(f"  [{nid}] {c.name} (قدرت: {c.total_military()})")

        try:
            target_id = int(input("\nشماره کشور هدف: "))
            if target_id not in valid_neighbors:
                print("هدف نامعتبر یا همسایه نیست")
                time.sleep(1)
                return
        except ValueError:
            return

        target = self.countries[target_id]

        # انتخاب نوع حمله
        print("\nنوع حمله:")
        print("  [1] زمینی (تانک) - فقط همسایه")
        print("  [2] هوایی (جنگنده)")
        print("  [3] موشکی")

        try:
            atk_type = int(input("انتخاب: "))
        except ValueError:
            return

        if atk_type == 1:
            unit_key = "tank"
        elif atk_type == 2:
            unit_key = "fighter"
        elif atk_type == 3:
            unit_key = "missile"
        else:
            return

        # جمع‌آوری نیرو از همه ایالت‌ها
        available = player.total_troops().get(unit_key, 0)
        if available <= 0:
            print(f"❌ هیچ {UNIT_TYPES[unit_key]['name']} نداری!")
            time.sleep(1.2)
            return

        print(f"تعداد موجود از {UNIT_TYPES[unit_key]['name']}: {available}")
        try:
            num = int(input("چند تا می‌فرستی؟ "))
            if num <= 0 or num > available:
                print("تعداد نامعتبر")
                time.sleep(1)
                return
        except ValueError:
            return

        # محاسبه قدرت حمله
        attack_power = UNIT_TYPES[unit_key]["attack"] * num
        defense_power = target.total_military() + 30  # کمی دفاع پایه

        print(f"\n⚔  قدرت حمله تو: {attack_power}")
        print(f"🛡  قدرت دفاع دشمن: {defense_power}")

        # نتیجه
        if attack_power > defense_power * 1.1:
            # پیروزی - تصرف یک ایالت تصادفی
            if target.states:
                stolen = random.choice(target.states)
                target.states.remove(stolen)
                stolen.owner_id = self.player_id
                # نیروهای باقی‌مانده دشمن در آن ایالت نابود می‌شن
                stolen.troops = {}
                player.states.append(stolen)
                print(f"\n🎉 پیروزی! ایالت «{stolen.name}» از {target.name} تصرف شد!")
                # کمی تلفات
                loss = max(1, num // 4)
                self._remove_troops(player, unit_key, loss)
                print(f"تلفات تو: {loss} {UNIT_TYPES[unit_key]['name']}")
            else:
                print("دشمن ایالتی ندارد!")
        elif attack_power > defense_power * 0.7:
            print("\n⚔ نبرد سخت بود. هیچ ایالتی تصرف نشد ولی به دشمن آسیب زدی.")
            loss = max(1, num // 2)
            self._remove_troops(player, unit_key, loss)
            # آسیب به دشمن
            self._damage_enemy(target, attack_power // 3)
        else:
            print("\n❌ حمله شکست خورد!")
            loss = max(1, num * 2 // 3)
            self._remove_troops(player, unit_key, loss)
            print(f"تلفات سنگین: {loss} {UNIT_TYPES[unit_key]['name']}")

        time.sleep(2.5)

    def _remove_troops(self, country: Country, unit_key: str, amount: int):
        remaining = amount
        for state in country.states:
            if remaining <= 0:
                break
            have = state.troops.get(unit_key, 0)
            take = min(have, remaining)
            state.troops[unit_key] = have - take
            if state.troops[unit_key] <= 0:
                state.troops.pop(unit_key, None)
            remaining -= take

    def _damage_enemy(self, country: Country, damage: int):
        # آسیب تصادفی به نیروها
        for state in country.states:
            for utype in list(state.troops.keys()):
                if damage <= 0:
                    return
                loss = min(state.troops[utype], max(1, damage // 40))
                state.troops[utype] -= loss
                if state.troops[utype] <= 0:
                    state.troops.pop(utype, None)
                damage -= loss * 20

    def ai_turn(self):
        """هوش مصنوعی ساده برای بقیه کشورها"""
        for country in self.countries:
            if country.is_player or country.num_states() == 0:
                continue

            # درآمد
            country.money += country.total_income()

            # تصمیم ساده
            action = random.random()

            if action < 0.45 and country.money > 1000:
                # ساخت ساختمان
                state = random.choice(country.states)
                btype = random.choice(list(BUILDING_TYPES.keys()))
                cost = BUILDING_TYPES[btype]["cost"]
                if country.money >= cost:
                    country.money -= cost
                    state.buildings[btype] = state.buildings.get(btype, 0) + 1

            elif action < 0.75 and country.money > 800:
                # آموزش نیرو
                state = random.choice(country.states)
                utype = random.choice(list(UNIT_TYPES.keys()))
                cost = UNIT_TYPES[utype]["cost"]
                if country.money >= cost:
                    country.money -= cost
                    state.troops[utype] = state.troops.get(utype, 0) + 1

            elif action < 0.90:
                # حمله به همسایه تصادفی
                neighbors = [n for n in NEIGHBORS.get(country.id, []) if self.countries[n].num_states() > 0 and n != self.player_id]
                if neighbors and country.total_military() > 80:
                    target_id = random.choice(neighbors)
                    target = self.countries[target_id]
                    # حمله ساده
                    atk = country.total_military()
                    dfn = target.total_military() + 20
                    if atk > dfn * 1.2 and target.states:
                        stolen = random.choice(target.states)
                        target.states.remove(stolen)
                        stolen.owner_id = country.id
                        stolen.troops = {}
                        country.states.append(stolen)

    def end_turn(self):
        player = self.countries[self.player_id]
        income = player.total_income()
        player.money += income
        print(f"\n💰 درآمد این نوبت: +{income}")
        print(f"پول فعلی: {player.money}")

        # نوبت AI
        print("\n⏳ نوبت بقیه کشورها...")
        self.ai_turn()
        time.sleep(1.2)

        self.turn += 1

        # چک پیروزی/شکست ساده
        if player.num_states() == 0:
            print("\n💀 همه ایالت‌هات رو از دست دادی. بازی تمام شد.")
            self.running = False
        elif player.num_states() >= 25:
            print("\n🏆 تبریک! امپراتوری بزرگی ساختی. پیروز شدی!")
            self.running = False

    def main_menu(self):
        while self.running:
            self.clear_screen()
            self.print_header()
            self.show_status()
            self.show_neighbors()

            print("منو:")
            print("  [1] ساخت ساختمان (معدن / پالایشگاه / ...)")
            print("  [2] آموزش نیرو (تانک / جنگنده / موشک)")
            print("  [3] حمله به همسایه")
            print("  [4] پایان نوبت (دریافت درآمد + حرکت AI)")
            print("  [5] وضعیت کامل کشورها")
            print("  [0] خروج از بازی")

            choice = input("\nانتخاب تو: ").strip()

            if choice == "1":
                self.build_menu()
            elif choice == "2":
                self.train_menu()
            elif choice == "3":
                self.attack_menu()
            elif choice == "4":
                self.end_turn()
                if self.running:
                    input("\nادامه بده (Enter)...")
            elif choice == "5":
                self.show_all_countries()
            elif choice == "0":
                print("خروج از بازی...")
                self.running = False
            else:
                print("گزینه نامعتبر")
                time.sleep(0.8)

    def show_all_countries(self):
        self.clear_screen()
        self.print_header()
        print(f"{'نام':<15} {'ایالت':>6} {'پول':>8} {'قدرت نظامی':>12}")
        print("-" * 50)
        for c in sorted(self.countries, key=lambda x: -x.num_states()):
            if c.num_states() == 0:
                continue
            mark = "👤" if c.is_player else "  "
            print(f"{mark}{c.name:<13} {c.num_states():>6} {c.money:>8} {c.total_military():>12}")
        print()
        input("بازگشت (Enter)...")

    def run(self):
        self.select_country()
        self.main_menu()
        print("\nخداحافظ! امیدوارم خوشت اومده باشه.")
        print("نسخه بعدی می‌تونه آنلاین و چندنفره بشه.")


if __name__ == "__main__":
    game = Game()
    game.run()
