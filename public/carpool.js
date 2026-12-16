import { sameSquad } from './challenges.js'
import { leaveSeat, nearCar, seat, stepCars } from './driving.js'
import { isMotorcycle } from './fleet.js'

// HUD snapshots contain an array. The server already has a player index.
function lookup(players, id) {
  return Array.isArray(players) ? players.find((p) => p.id === id) : players.get(id)
}

function riding(p, car) {
  return p?.alive && !p.flight && p.car === car.id
}

export function nearRide(p, cars, players) {
  if (p.away || p.flight) return null
  return nearCar(p, cars, (car) => {
    if (car.driver == null) return !car.passengers?.length
    if (isMotorcycle(car.id) || car.passengers?.length >= 3) return false
    if (typeof p.squad !== 'string') return false
    const driver = lookup(players, car.driver)
    return riding(driver, car) && sameSquad(p, driver)
  })
}

// A player's car link and the vehicle roster must agree. A respawn or a
// departure may already have removed one side before the next driving tick.
function reconcile(car, players) {
  if (car.driver == null && !car.passengers?.length) return null
  const passengers = car.passengers ?? []
  for (let i = passengers.length - 1; i >= 0; i--) {
    const p = lookup(players, passengers[i])
    if (riding(p, car)) continue
    if (p?.car === car.id) p.car = null
    passengers.splice(i, 1)
  }

  const driver = lookup(players, car.driver)
  if (riding(driver, car)) return driver
  if (driver?.car === car.id) driver.car = null
  car.speed = car.steer = 0
  car.driver = null
  if (!passengers.length) return null

  // Only squadmates can board. Prefer the first connected passenger, but
  // keep the car reserved if the remaining riders are all reconnecting.
  const next = passengers.findIndex((id) => !lookup(players, id).away)
  car.driver = passengers.splice(Math.max(0, next), 1)[0]
  return lookup(players, car.driver)
}

export function useRide(p, cars, players) {
  if (!p.alive || p.away || p.flight) return false
  if (p.car == null) {
    const car = nearRide(p, cars, players)
    if (!car) return false
    car.passengers ??= []
    if (car.driver == null) car.driver = p.id
    else car.passengers.push(p.id)
    p.car = car.id
    seat(p, car)
    return true
  }

  const car = cars.find((c) => c.id === p.car)
  if (!car || (car.driver !== p.id && !car.passengers?.includes(p.id))) return false
  if (!leaveSeat(p, car, cars, players)) return false
  reconcile(car, players)
  return true
}

// Only for permanent removal from the world. Voluntary exits in the world
// must pass the full door and walking-path checks in useRide.
export function dropRider(p, cars, byId) {
  if (!p) return false
  const car = cars.find((c) => c.driver === p.id || c.passengers?.includes(p.id))
  p.car = null
  if (!car) return false
  reconcile(car, byId)
  return true
}

export function advanceRides(cars, byId, inputs, dt) {
  if (!Number.isFinite(dt) || dt <= 0) return
  const controls = new Map()
  for (const car of cars) {
    const driver = reconcile(car, byId)
    if (!driver) continue
    if (driver.away) car.speed = car.steer = 0
    else controls.set(driver.id, inputs.get(driver.id))
  }
  stepCars(cars, byId, controls, dt)
  for (const car of cars) {
    if (!car.passengers?.length) continue
    for (const id of car.passengers) seat(byId.get(id), car)
  }
}
