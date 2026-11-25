# Flyweight

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/flyweight>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Structural
- **Other name**: Cache

## Intent

The pattern lets more objects fit into the available RAM. Many objects share the common parts of their state. Each object does not keep all of the data itself.

## Problem

A program creates a very large number of small objects. Each is a separate object with much data. At some point, new objects do not fit into the remaining RAM, and the program fails. On a computer with less memory, this occurs sooner.

## Solution

Examine the class of these objects. Some fields can use much more memory than the other fields. Frequently, these fields contain almost the same data in all the objects.

Other fields are unique to each object and change over time. They describe the changing context of the object. The large fields stay constant.

The constant data of an object usually has the name *intrinsic state*. It is in the object, and other objects can read it but not change it. The remaining state is the *extrinsic state*. Other objects frequently change it from outside.

The pattern removes the extrinsic state from the object. The methods that need it get it as arguments. Only the intrinsic state stays, so the object can serve in different contexts. You need fewer objects, because they differ only in the intrinsic state. That state has far fewer variations.

An object that keeps only the intrinsic state is a *flyweight*.

### Extrinsic state storage

Usually, the container that held the objects before the pattern keeps the extrinsic state.

The container can keep each extrinsic field in an array of its own, plus one array of flyweight references. These arrays must stay synchronized, so that one index gives all the data of one object.

A better solution is a separate context class. Each context object keeps the extrinsic state and a reference to the flyweight object. Then the container needs only one array.

There are as many context objects as original objects. But they are much smaller, because the largest fields are now in a few flyweight objects. Many small contexts share one large flyweight and do not keep copies of its data.

### Flyweight and immutability

One flyweight object can serve different contexts. Thus nothing must be able to change its state. A flyweight sets its state one time, through its constructor parameters. It must not have setters or public fields.

### Flyweight factory

For easier access, a factory method can control a pool of existing flyweights.

- The client gives the method the intrinsic state that it needs.
- The method returns an existing flyweight with this state.
- If none exists, the method makes one, puts it in the pool, and returns it.

The method can be in the flyweight container, which is the most obvious location. It can also be in a new factory class, or be a static method of the flyweight class.

## Structure

```mermaid
classDiagram
    class FlyweightFactory {
        -cache: Flyweight[]
        +getFlyweight(repeatingState)
    }
    class Flyweight {
        -repeatingState
        +operation(uniqueState)
    }
    class Context {
        -uniqueState
        -flyweight
        +Context(repeatingState, uniqueState)
        +operation()
    }
    class Client
    FlyweightFactory o-- Flyweight
    Context --> FlyweightFactory
    Context --> Flyweight
    Client *-- Context
    note for FlyweightFactory "getFlyweight(repeatingState):\nif (cache[repeatingState] == null)\n  cache[repeatingState] =\n    new Flyweight(repeatingState)\nreturn cache[repeatingState]"
    note for Context "Context(repeatingState, uniqueState):\nthis.uniqueState = uniqueState\nthis.flyweight =\n  factory.getFlyweight(repeatingState)\noperation():\nflyweight.operation(uniqueState)"
```

Roles:

1. The pattern is only an optimization.
   - First make sure that your program has a RAM problem, and that many similar objects in memory together cause it.
   - Make sure that no other useful solution exists.
2. **Flyweight** contains the part of the state of the original object that many objects can share.
   - One flyweight object can be in use in many different contexts.
   - The state in a flyweight is the *intrinsic* state. The state that goes to the methods of the flyweight as arguments is the *extrinsic* state.
3. **Context** contains the extrinsic state, which is unique for each original object. A context and its flyweight together hold all the state of one original object.
4. Usually, the flyweight class keeps the behavior of the original object.
   - Then each caller of a flyweight method must also give the applicable parts of the extrinsic state as arguments.
   - Alternatively, the behavior can move to the context class. Then the context uses the linked flyweight only as a data object.
5. **Client** calculates or keeps the extrinsic state of the flyweights. For the client, a flyweight is a template object. The client configures it at runtime with context data in the arguments of its methods.
6. **Flyweight Factory** controls a pool of existing flyweights.
   - Clients do not create flyweights directly. They call the factory with parts of the intrinsic state that they need.
   - The factory returns an earlier flyweight that matches the search criteria. If none matches, it creates a new one.

## Sketch

```text
// Flyweight: shared, immutable glyph data.
class GlyphShape
    field outline: VectorPath      // Large.
    field fontName
    constructor(fontName, character)
        this.fontName = fontName
        this.outline = loadOutline(fontName, character)
    method draw(canvas, x, y, size)
        canvas.fill(outline.scaled(size), x, y)

class GlyphFactory
    field cache: Map<string, GlyphShape>
    method get(fontName, character): GlyphShape
        key = fontName + ":" + character
        if cache[key] == null
            cache[key] = new GlyphShape(fontName, character)
        return cache[key]

// Context: small, unique for each character in a text.
class PlacedGlyph
    field x, y, size
    field shape: GlyphShape
    method draw(canvas)
        shape.draw(canvas, x, y, size)

// One million placed glyphs share about one hundred shapes.
for each (character, x, y) in layout(text)
    shape = factory.get("Serif", character)
    page.glyphs.append(new PlacedGlyph(x, y, 12, shape))
```

## Use it when

- Only when the program must keep so many objects that they almost fill the available RAM.
  - The benefit depends very much on how and where you use the pattern. It is most useful when these conditions are all true:
    - The application must create a very large number of similar objects.
    - These objects use all the available RAM on the target device.
    - The objects contain duplicate states. You can move these states out and share them between many objects.

## How to implement

1. Divide the fields of the future flyweight class into two groups:
   - The intrinsic state: the fields with constant data that many objects duplicate.
   - The extrinsic state: the fields with context data that is unique to each object.
2. Keep the intrinsic fields in the class. Make sure that they are immutable. They get their initial values only in the constructor.
3. Examine each method that uses an extrinsic field. For each such field, add a new parameter to the method. Use the parameter, not the field.
4. Optionally, create a factory class that controls the pool of flyweights.
   - The factory looks for an existing flyweight before it creates a new one.
   - Then clients must get flyweights only from the factory. They describe each flyweight by its intrinsic state.
5. To call flyweight methods, the client must keep or calculate the extrinsic state (the context).
   - For convenience, you can move the extrinsic state and the field that refers to the flyweight to a separate context class.

## Benefits

- If your program has very many similar objects, you can save much RAM.

## Costs

- Possibly you exchange RAM for CPU cycles. This occurs when each flyweight call must calculate some context data again.
- The code is much more complicated. New team members can find it difficult to understand why an entity has its state in two parts.

## Relations

- To use less RAM, you can implement shared leaf nodes of a [Composite](composite.md) tree as [Flyweights](flyweight.md).
- [Flyweight](flyweight.md) shows how to make many small objects. [Facade](facade.md) shows how to make one object that represents a full subsystem.
- [Flyweight](flyweight.md) would be similar to [Singleton](singleton.md) if you could put all shared states of the objects into one flyweight object. But the two patterns have two basic differences:
  1. A [Singleton](singleton.md) must have only one instance. A [Flyweight](flyweight.md) class can have many instances with different intrinsic states.
  2. A [Singleton](singleton.md) object can be mutable. [Flyweight](flyweight.md) objects are immutable.
