---
file_name: faster-than-the-eye
title: Faster than the eye and always high-precision
description: "High-throughput dynamic weighing: how it works and what keeps it precise. A technical article from OS-Technology Ukraine."
coverImage: /assets/wiki/2026-11-23-19.00.29.webp
order: 4
equipmentCategories:
  - checkweigher
  - catchweigher
---

**How it works. What matters most. And what you need to know.**

What is the difference between Formula 1 and ordinary road traffic? It is not only speed. To reach the limit of what is possible, you need a complete system in which aerodynamics, chassis, tires, data, engine and driver work in perfect harmony. Top performance is the result of many factors interacting flawlessly.

Ultra-fast weighing is no different. Take weighing 700 products per minute. This figure represents a new dimension in weighing, because it corresponds to a cycle time of about 86 milliseconds per product. The effective weighing time is in fact much shorter. At the same time, external factors must be taken into account within this extremely short interval. Air currents, vibrations and the movement of the product all become factors that affect measurement accuracy.

## 700 units per minute: this calculation changes everything

When people hear the term "throughput", they think of power. In measurement technology it is, above all, a unit of time.

**700 units per minute means:**

**60 seconds / 700 = 0.0857 seconds**

**or about 86 milliseconds per unit.**

However, these 86 milliseconds are not the actual weighing time. They are the time budget per cycle: within this window the product must enter the weighing conveyor, be weighed there and leave it.

And all of this must happen while the next product is already entering the weighing platform. So on ultra-fast lines only a fraction of these 86 milliseconds is left for the actual determination of the weight.

## How can a scale measure weight accurately in just a few milliseconds?

In ultra-fast weighing, the product is not first placed on the scale and measured after it has come to a complete stop, as happens on static scales. It moves along the weighing conveyor, and in that brief moment the system measures the force the product exerts. To ensure accurate operation even at high speeds, Wipotec checkweighers work on the principle of electromagnetic force restoration (EMFR).

As soon as a product reaches the weighing conveyor, its weight acts on the measuring mechanism. This force would cause the mechanics, and therefore the lever and coil system, to move slightly out of its neutral position. With electromagnetic force restoration, as used in ultra-fast scales, such movement is not allowed. Instead, the system uses an active control loop that instantly compensates the external force created by the product, keeping the mechanics in the neutral position.

The key component here is a coil placed in the field of a permanent magnet. Under the weight of the product, the coil "tries" to leave its ideal position in the magnetic field, so the mechanics would undergo a minimal deflection. It is exactly this deflection that a sensor detects. It registers even extremely small movements; the displacement is only a few nanometers.

As soon as the sensor detects a deflection, the control system intervenes: the current in the coil is adjusted so that the coil creates a counteracting force in the field of the permanent magnet, which balances the weight of the product. The deflection is thus "corrected" instantly. The measuring system undergoes no mechanical deflection that could stress the material. It stays practically in its original position.

So the actual measured value is determined not by the distance the mechanics has travelled, but by the control variable of the compensation: the magnitude of the coil current needed to counterbalance the weight. It is proportional to the weight, and therefore proportional to the mass of the product.

This current is measured precisely with a measuring resistor and then converted into a digital signal by an analog-to-digital converter (ADC). A microprocessor processes this signal and finally outputs the result as a digital weight value.

This principle is used to ensure accurate weight measurement at very high throughput.

Put simply: the scale does not wait for the mechanical system to settle. Instead, it actively holds the mechanics in the neutral position and calculates the weight value from the amount of compensation required to do so. And all of this happens in just a few milliseconds.

## What is ultra-fast weighing really?

Ultra-fast weighing is not a static process. Quite the opposite. Products move along the weighing conveyor, and the measurement takes place while they are moving. With such extremely short time windows, however, even the smallest external influences can seriously disturb measurement accuracy.

These external factors mainly include:

* Air currents
* Vibrations
* Characteristics of the product and its packaging
* Conveyor technology

## Air: why the invisible suddenly becomes measurable

In practice this means: air movement is minimized in the zones where it could cause measurement errors.

This is because extraction systems, compressed-air nozzles, open doors or turbulence along high-speed conveyor belts create local air currents that can affect the measuring system or slightly reduce the load of light packages.

A protective housing, controlled air flow and shielding of the weighing zone minimize external influences and ensure reliable measurements.

## Vibrations: when the line itself creates interference

In highly dynamic measurements, any vibration can distort the weight signal. A system can settle within a wide measuring window. In a narrow window, where only a few milliseconds are available, this cannot happen.

An environment that seems harmless at first can then quickly become a destabilizing factor: nearby equipment, the movement of forklifts, the structure of the building, the building's utility systems and so on.

In particular, the conveyor system of the scale itself is also a key element. Rollers, motors, toothed belts and belts cause disturbances. Accurate weighing requires low measurement uncertainty.

This is why ultra-fast weighing depends not only on the measuring principle but also requires a well-coordinated system configuration with proper product feeding, optimal transitions between belts and stable speed. All of these factors determine whether the product can enter the weighing conveyor without disturbance.

The mechanical requirements are a stable system structure and effective vibration isolation. Modern high-performance systems, such as Wipotec equipment, use digital compensation methods to provide additional reliability when determining the measured values.

## Products: why not all products can be weighed the same way

One of the biggest challenges in ultra-fast weighing is the product itself. Two products that are identical in every way may have the same target weight, yet behave completely differently.

The key factors are shape and center of gravity.

A flat, solid product has a stable position, hardly tips over and behaves neutrally on the conveyor belt. A vertical bottle is a narrow cylinder with a high center of gravity; it tends to tip over and is more sensitive to disturbances and changes.

Similar considerations apply to pouches and flexible packaging: they can deform, which changes the behavior of the product and so affects the weighing process.

The bottom line: ultra-fast weighing cannot rely on a single universal setting to serve a wide range of industrial applications reliably and safely.

It is a task in which, as weighing speed grows, more and more factors and variables have an influence. The product is only one of them. All of these factors must be considered and taken into account when designing the measuring system.

So the design and configuration of ultra-fast scales require a detailed analysis and knowledge of the product itself and its specific behavior during transport.

## Conclusion

Ultra-fast weighing is a dynamic measuring task carried out within extremely limited time windows.

The achievable measurement accuracy is determined not only by the measuring principle but also, to a large extent, by the interaction of system dynamics, product transport, conveyor technology and environmental conditions.

Only a system solution that is designed as a whole and optimized for the specific application can deliver stable, reproducible measurement results at high throughput.
