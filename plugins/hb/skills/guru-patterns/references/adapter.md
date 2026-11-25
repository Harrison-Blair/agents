# Adapter

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/adapter>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Structural
- **Other name**: Wrapper

## Intent

The pattern lets objects work together when their interfaces are not compatible.

## Problem

Your application has data in one format. A third-party library accepts data only in a different format.

You can change the library to accept your format. But this can break existing code that depends on the library. Also, the source code of the library can be unavailable. Then this approach is not possible.

## Solution

Create an *adapter*. This special object changes how one object looks to a second object, so that the second object can use it.

The adapter wraps one of the objects and hides the complexity of the conversion. The wrapped object does not know about the adapter. Example: an adapter around an object that gives dates as text can give all its dates as numbers.

An adapter can convert data between formats. It can also help objects with different interfaces work together. The steps:

1. The adapter gets an interface that is compatible with one of the existing objects.
2. The existing object uses this interface to call the adapter methods safely.
3. When the adapter gets a call, it sends the request to the second object. It uses the format and the order that the second object expects.

Sometimes a two-way adapter is possible. It converts calls in the two directions.

Thus you can make one adapter for each library class that your code uses directly. Your code then uses the library only through these adapters. Each adapter converts the incoming data and calls the applicable methods of the wrapped library object.

## Structure

Object adapter. This variant uses object composition. The adapter wraps one object and has the interface of the other. All popular programming languages support it.

```mermaid
classDiagram
    class Client
    class ClientInterface {
        <<interface>>
        +method(data)
    }
    class Adapter {
        -adaptee: Service
        +method(data)
    }
    class Service {
        +serviceMethod(specialData)
    }
    Client --> ClientInterface
    ClientInterface <|.. Adapter
    Adapter --> Service
    note for Adapter "method(data):\nspecialData = convertToServiceFormat(data)\nreturn adaptee.serviceMethod(specialData)"
```

Roles:

1. **Client** is a class with the existing business logic of the program.
2. **Client Interface** describes a protocol. Other classes must follow it to work with the client code.
3. **Service** is a useful class, usually third-party or legacy code. The client cannot use it directly, because its interface is not compatible.
4. **Adapter** can work with the client and with the service.
   - It implements the client interface and wraps the service object.
   - The client calls it through the client interface. The adapter converts each call to a call that the wrapped service can use.
5. The client code does not have a coupling to the concrete adapter class while it uses the adapter through the client interface.
   - Thus you can add new types of adapters to the program and not break the existing client code.
   - This can help when the interface of the service class changes or when a different class replaces it. You create a new adapter class and do not change the client code.

Class adapter. The adapter inherits the interfaces of the two objects together. This uses inheritance. Only programming languages with multiple inheritance can implement it, for example C++.

```mermaid
classDiagram
    class Client
    class ExistingClass {
        +method(data)
    }
    class Service {
        +serviceMethod(specialData)
    }
    class Adapter {
        +method(data)
    }
    Client --> ExistingClass
    ExistingClass <|-- Adapter
    Service <|-- Adapter
    note for Adapter "method(data):\nspecialData = convertToServiceFormat(data)\nreturn serviceMethod(specialData)"
```

Roles:

1. **Class Adapter** does not wrap an object, because it inherits behaviors from the client class and from the service. The conversion occurs in the overridden methods. You can use the adapter in the place of an existing client class.

## Sketch

```text
// The interface that the application uses.
interface TemperatureSensor
    method readCelsius(): number

// A third-party class. You cannot change it.
class LegacyThermometer
    method getFahrenheitTimes10(): integer

class ThermometerAdapter implements TemperatureSensor
    field device: LegacyThermometer
    constructor(device: LegacyThermometer)
        this.device = device
    method readCelsius(): number
        raw = device.getFahrenheitTimes10()
        fahrenheit = raw / 10
        return (fahrenheit - 32) * 5 / 9

class ClimateMonitor
    field sensor: TemperatureSensor
    constructor(sensor: TemperatureSensor)
        this.sensor = sensor
    method check()
        if sensor.readCelsius() > 30
            raiseAlarm()

monitor = new ClimateMonitor(new ThermometerAdapter(new LegacyThermometer()))
monitor.check()
```

## Use it when

- You want to use an existing class, but its interface is not compatible with the other parts of your code.
  - The adapter is a middle class that converts between your code and the class with the unusual interface. That class can be legacy code or third-party code.
- You want to use some existing subclasses again, but they do not have some common functions. You cannot add these functions to the superclass.
  - You can extend each subclass and put the missing functions into new child classes. But then you must copy the same code into all these new classes. See the smell [Duplicate Code](../../guru-refactor/references/smells.md#duplicate-code).
  - A better solution is to put the missing functions into an adapter class. Wrap the objects that do not have the functions in the adapter. They get the functions dynamically.
  - For this, all target classes need one shared interface. The field of the adapter must have that interface type.
  - This approach is very similar to the [Decorator](decorator.md) pattern.

## How to implement

1. Make sure that you have a minimum of two classes with interfaces that are not compatible:
   - A useful *service* class that you cannot change. Frequently it is third-party code, legacy code, or code with many existing dependencies.
   - One or more *client* classes that the service class can help.
2. Declare the client interface. It describes the communication of the clients with the service.
3. Make an adapter class that follows the client interface. For now, its methods have no body.
4. Add a field to the adapter class. The field keeps a reference to the service object.
   - Usually, the constructor initializes this field.
   - Sometimes it is easier to give the service object to the adapter as an argument of each method call.
5. In the adapter class, implement each method of the client interface, one at a time. The service object does most of the real work. The adapter does only the conversion of the interface or of the data format.
6. The clients use the adapter through the client interface. Then you can change or extend the adapters, and the client code stays the same.

## Benefits

- Single Responsibility Principle: the code that converts interfaces or data is separate from the primary business logic.
- Open/Closed Principle: you can add new types of adapters and not break the existing client code. The condition is that the client code uses the adapters through the client interface.

## Costs

- The code becomes more complicated in total, because you must add new interfaces and classes.
- Sometimes a change to the service class, to match your other code, is easier.

## Relations

- Usually, you design [Bridge](bridge.md) at the start. Then you can develop the parts of an application independently. You usually use [Adapter](adapter.md) with an existing application. It makes classes work together that are otherwise not compatible.
- [Adapter](adapter.md) gives a fully different interface to an existing object. With [Decorator](decorator.md), the interface stays the same or becomes larger. Also, [Decorator](decorator.md) supports recursive composition. [Adapter](adapter.md) does not.
- With [Adapter](adapter.md), you access an existing object through a different interface. With [Proxy](proxy.md), the interface stays the same. With [Decorator](decorator.md), you access the object through an improved interface.
- [Facade](facade.md) defines a new interface for existing objects. [Adapter](adapter.md) tries to make the existing interface usable. Usually, [Adapter](adapter.md) wraps only one object. [Facade](facade.md) works with a full subsystem of objects.
- [Bridge](bridge.md), [State](state.md), and [Strategy](strategy.md) have very similar structures. To some degree, [Adapter](adapter.md) also has this structure. All of them use composition: they send work to other objects. But each pattern solves a different problem. A pattern is more than one way to arrange your code. It can also tell other developers which problem it solves.
