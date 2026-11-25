# Singleton

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/singleton>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Creational

## Intent

The pattern makes sure that a class has only one instance. It also gives global access to that instance.

## Problem

The pattern solves two problems together. Thus it breaks the Single Responsibility Principle.

1. **A class must have only one instance.**
   - The most frequent reason is to control access to a resource that many parts share. Examples are a database and a file.
   - You create an object. Later, you try to create a new object. You get the first object again, not a new one.
   - A regular constructor cannot do this. By design, each constructor call returns a new object.
2. **The program needs global access to that instance.**
   - Global variables can keep important objects and are easy to use. But they are not safe. Any code can write over their contents and cause the application to fail.
   - Like a global variable, the pattern lets each part of the program access an object. But it does not let other code write over that instance.
   - Also, you do not want the code that solves the first problem in many places of the program. It is better in one class, especially when the other code already depends on that class.

Now the pattern is so popular that people can use the name *singleton* for a class that solves only one of these problems.

## Solution

Each implementation of the pattern has these two steps:

- Make the default constructor private. Then other objects cannot use the `new` operator with the class.
- Create a static creation method that does the work of a constructor.
  - Internally, the method uses the private constructor to make the object. It keeps the object in a static field.
  - Each later call to the method returns the object from that field.

Each part of your code that can access the class can call its static method. Each call returns the same object.

## Structure

```mermaid
classDiagram
    class Singleton {
        -instance: Singleton$
        -Singleton()
        +getInstance() Singleton$
    }
    class Client
    Client --> Singleton
    Singleton --> Singleton
    note for Singleton "getInstance():\nif (instance == null)\n  // In a multithreaded app,\n  // put a thread lock here.\n  instance = new Singleton()\nreturn instance"
```

Roles:

1. **Singleton** declares the static method `getInstance`. This method returns the same instance of the class each time.
   - Hide the constructor of the class from the client code.
   - A call to `getInstance` must be the only way to get the singleton object.

## Sketch

```text
class AppSettings
    // The one instance. It is static.
    static field instance: AppSettings = null
    field values: Map

    // Private. Other code cannot call "new AppSettings()".
    private constructor()
        values = readFile("settings.ini")

    static method getInstance(): AppSettings
        lock settingsLock
            if instance == null
                instance = new AppSettings()
        return instance

    method get(key)
        return values[key]

// Two parts of the program get the same object.
a = AppSettings.getInstance()
b = AppSettings.getInstance()
// a and b are the same instance.
timeout = a.get("timeout")
```

## Use it when

- A class of your program must have only one instance, and all clients use that instance. Example: one database object that different parts of the program share.
  - The pattern removes all other ways to create objects of the class. Only the special creation method remains.
  - This method creates a new object, or it returns the existing object if it created one before.
- You need stricter control over global variables.
  - Global variables do not have this guarantee. The pattern makes sure that the class has only one instance.
  - Only the singleton class itself can replace the stored instance.
  - You can change this limit at any time and permit a different number of instances. You change only the body of the `getInstance` method.

## How to implement

1. Give the class a private static field. This field keeps the singleton instance.
2. Add a public static creation method. It returns that instance.
3. In the static method, use lazy initialization.
   - On its first call, the method creates a new object and puts it in the static field.
   - On each later call, the method returns that instance.
4. Make the class constructor private. The static method of the class can still call it. Other objects cannot.
5. Find each direct call to the singleton constructor in the client code. Replace it with a call to the static creation method.

## Benefits

- You can be sure that the class has only one instance.
- You get global access to that instance.
- The program initializes the singleton object only at the first request for it.

## Costs

- The pattern breaks the Single Responsibility Principle, because it solves two problems together.
- The pattern can hide a bad design. Example: the program components have too much knowledge of each other.
- In a multithreaded environment, the pattern needs special work. If not, more than one thread can create a singleton object.
- Unit tests of the client code can be difficult.
  - Many test frameworks use inheritance to make mock objects.
  - The singleton constructor is private, and most languages do not let you override static methods.
  - Thus you must find a different way to mock the singleton. Alternatively, do not write the tests, or do not use the pattern.

## Relations

- Frequently, you can change a [Facade](facade.md) class into a [Singleton](singleton.md). In most cases one facade object is sufficient.
- [Flyweight](flyweight.md) would be similar to [Singleton](singleton.md) if you could put all shared states of the objects into one flyweight object. But the two patterns have two basic differences:
  1. A [Singleton](singleton.md) must have only one instance. A [Flyweight](flyweight.md) class can have many instances with different intrinsic states.
  2. A [Singleton](singleton.md) object can be mutable. [Flyweight](flyweight.md) objects are immutable.
- You can implement each of [Abstract Factory](abstract-factory.md), [Builder](builder.md), and [Prototype](prototype.md) as a [Singleton](singleton.md).
