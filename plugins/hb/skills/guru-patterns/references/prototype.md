# Prototype

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/prototype>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Creational
- **Other name**: Clone

## Intent

The pattern copies existing objects. Your code does not get a dependency on the classes of these objects.

## Problem

An exact copy of an object needs two steps. First, make an empty object of the class of the original. Then copy the value of each field of the original object to the new object.

This method does not always work. Some fields of an object can be private. Code outside the object cannot see them.

The direct method has a second problem. You must know the class of the object to make a copy. Thus your code gets a dependency on that class. Also, sometimes you know only the interface of the object and not its concrete class. Example: a method parameter accepts any object that follows a given interface.

## Solution

The objects that you copy do the copy operation themselves. The pattern declares one common interface for all objects that can make a copy of themselves. Through this interface, your code clones an object with no coupling to its class. Usually, its only method is `clone`.

The `clone` method is almost the same in each class. It makes a new instance of its own class and copies each field value of the old object into the new object. It can also copy private fields. Most programming languages let an object access the private fields of other objects of the same class.

An object that can clone itself is a *prototype*. Your objects can have many fields and a very large number of possible configurations. Then cloning can possibly replace subclasses.

Make a set of objects with different configurations. When you need an object like one of them, clone that prototype. Do not construct a new object.

## Structure

Basic implementation:

```mermaid
classDiagram
    class Prototype {
        <<interface>>
        +clone() Prototype
    }
    class ConcretePrototype {
        -field1
        +ConcretePrototype(prototype)
        +clone() Prototype
    }
    class SubclassPrototype {
        -field2
        +SubclassPrototype(prototype)
        +clone() Prototype
    }
    class Client
    Prototype <|.. ConcretePrototype
    ConcretePrototype <|-- SubclassPrototype
    Client --> Prototype
    note for Client "copy = existing.clone()"
    note for ConcretePrototype "ConcretePrototype(prototype):\nthis.field1 = prototype.field1\nclone():\nreturn new ConcretePrototype(this)"
    note for SubclassPrototype "SubclassPrototype(prototype):\nsuper(prototype)\nthis.field2 = prototype.field2\nclone():\nreturn new SubclassPrototype(this)"
```

Roles:

1. **Prototype** is an interface. It declares the cloning methods. Usually, it has only one method, `clone`.
2. **Concrete Prototype** implements the cloning method.
   - The method copies the data of the original object to the clone.
   - It can also handle some special cases of cloning. Examples are the cloning of linked objects and the removal of recursive dependencies.
3. **Client** can make a copy of each object that follows the prototype interface.

Prototype registry implementation:

```mermaid
classDiagram
    class Client
    class PrototypeRegistry {
        -items: Prototype[]
        +addItem(id: string, p: Prototype)
        +getById(id: string) Prototype
        +getByColor(color: string) Prototype
    }
    class Prototype {
        <<interface>>
        +getColor() string
        +clone() Prototype
    }
    class Button {
        -x, y, color
        +Button(x, y, color)
        +Button(prototype)
        +getColor() string
        +clone() Prototype
    }
    Client --> PrototypeRegistry
    PrototypeRegistry o-- Prototype
    Prototype <|.. Button
    note for Client "button = new Button(10, 40, 'red')\nregistry.addItem('LandingButton', button)\nbutton = registry.getByColor('red')"
    note for PrototypeRegistry "getByColor(color):\nforeach (item in items)\n  if (item.getColor() == color)\n    return item.clone()"
    note for Button "clone():\nreturn new Button(this)"
```

Roles:

1. **Prototype Registry** gives easy access to the prototypes that the program uses frequently.
   - It keeps a set of prebuilt objects that are ready for cloning.
   - The simplest registry is a hash map from a name to a prototype.
   - If a name is not a sufficient search criterion, you can build a registry with better search functions.

## Sketch

```text
interface Monster
    method clone(): Monster

class Goblin implements Monster
    field health
    field loot: List
    constructor(source: Goblin)
        this.health = source.health
        this.loot = source.loot.copy()
    method clone(): Monster
        return new Goblin(this)

class ArmoredGoblin extends Goblin
    field armor
    constructor(source: ArmoredGoblin)
        super(source)
        this.armor = source.armor
    method clone(): Monster
        return new ArmoredGoblin(this)

class MonsterRegistry
    field items: Map<string, Monster>
    method register(key, monster: Monster)
        items[key] = monster
    method spawn(key): Monster
        return items[key].clone()

registry = new MonsterRegistry()
registry.register("guard", configuredArmoredGoblin)
// The caller does not know the class ArmoredGoblin.
enemy = registry.spawn("guard")
```

## Use it when

- Your code must not depend on the concrete classes of the objects that it copies.
  - This occurs frequently when third-party code gives objects to your code through an interface. Your code does not know their concrete classes and cannot depend on them.
  - The pattern gives the client code one general interface for all objects that can clone themselves. Thus the client code does not depend on the concrete classes of the objects that it clones.
- You want fewer subclasses that are different only in how they initialize their objects.
  - Example: a complicated class needs a long configuration before you can use it. There are some common configurations, and their code is in many places in the application. To remove the duplication, you make some subclasses and put each common configuration in the constructor of a subclass. This removes the duplication, but now there are many subclasses with no other purpose.
  - With the pattern, a set of prebuilt objects with different configurations are the prototypes. The client finds the applicable prototype and clones it. It does not make an instance of a subclass for that configuration.

## How to implement

1. Create the prototype interface with the `clone` method. If a class hierarchy exists, you can instead add the method to each class of the hierarchy.
2. In each prototype class, define an alternative constructor. Its argument is an object of the same class.
   - The constructor copies the value of each field that the class defines from the argument object into the new instance.
   - In a subclass, call the parent constructor. Then the superclass copies its own private fields.
   - Some languages do not support method overloading. There you cannot make a separate prototype constructor. Then copy the data into the new clone in the `clone` method. A regular constructor is safer, because the `new` operator returns an object with a full configuration.
3. Usually, the cloning method has only one line. That line calls the `new` operator with the prototype constructor.
   - Each class must override the cloning method. The override uses the name of its own class with the `new` operator. If not, the cloning method can make an object of a parent class.
4. Optionally, add a central prototype registry for the prototypes that the program uses frequently.
   - The registry can be a new factory class. Or it can be a static method of the base prototype class that gets the prototype.
   - This method finds a prototype from search criteria that the client code gives it. The criteria can be a simple string tag or a complicated set of search parameters.
   - When the registry finds the applicable prototype, it clones it and returns the copy to the client.
   - Last, find the direct calls to the subclass constructors. Replace them with calls to the factory method that the registry has.

## Benefits

- You can clone objects and have no coupling to their concrete classes.
- You can clone prebuilt prototypes and remove repeated initialization code.
- You can make complicated objects more easily.
- For preset configurations of complicated objects, you get an alternative to inheritance.

## Costs

- The clone operation can be very difficult for complicated objects that have circular references.

## Relations

- Many designs start with [Factory Method](factory-method.md), which is less complicated and which subclasses can customize. They later change toward [Abstract Factory](abstract-factory.md), [Prototype](prototype.md), or [Builder](builder.md). These patterns are more flexible and more complicated.
- [Abstract Factory](abstract-factory.md) classes are frequently a set of [Factory Methods](factory-method.md). [Prototype](prototype.md) can also compose the methods of these classes.
- [Prototype](prototype.md) can help when you must keep copies of [Commands](command.md) in a history.
- Designs that use [Composite](composite.md) and [Decorator](decorator.md) very much can frequently get an advantage from [Prototype](prototype.md). It clones complicated structures, so you do not construct them again.
- [Prototype](prototype.md) does not use inheritance, so it does not have the drawbacks of inheritance. But the object that [Prototype](prototype.md) clones needs a complicated initialization. [Factory Method](factory-method.md) uses inheritance and needs no initialization step.
- Sometimes [Prototype](prototype.md) can be a simpler alternative to [Memento](memento.md). This works when the object whose state goes into the history is simple. The object must have no links to external resources, or the links must be easy to make again.
- You can implement each of [Abstract Factory](abstract-factory.md), [Builder](builder.md), and [Prototype](prototype.md) as a [Singleton](singleton.md).
