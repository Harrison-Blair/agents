# Composite

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/composite>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Structural
- **Other name**: Object Tree

## Intent

The pattern arranges objects in tree structures. You can then use a tree structure in the same way as a single object.

## Problem

The pattern is useful only when you can show the core model of your application as a tree.

Example: the model has simple items and containers. A container can hold simple items and smaller containers. Those containers can hold more items and containers, at any depth. You must calculate a total value for such a structure, for example a total size in bytes.

The direct approach opens each container and goes through all the items. In a program, a simple loop is not sufficient. You must know in advance the classes of the items and containers, the depth of the nesting, and other details. Thus the direct approach is very inconvenient or not possible.

## Solution

Use the items and the containers through one common interface. This interface declares the method that calculates the total.

For a simple item, the method returns the value of the item. For a container, the method goes through each element of the container, gets its value, and returns the total. If an element is a smaller container, that container does the same with its own contents. This continues until the method has the values of all inner components. A container can also add an extra amount of its own to the result, for example the size of its own index.

Thus the pattern lets you run a behavior recursively on all components of an object tree.

The largest benefit is that you do not need the concrete classes of the objects in the tree. You do not need to know if an object is a simple item or a complicated container. The common interface lets you use all of them in the same way. After your call, the objects themselves send the request down the tree.

## Structure

```mermaid
classDiagram
    class Client
    class Component {
        <<interface>>
        +execute()
    }
    class Leaf {
        +execute()
    }
    class Composite {
        -children: Component[]
        +add(c: Component)
        +remove(c: Component)
        +getChildren() Component[]
        +execute()
    }
    Client --> Component
    Component <|.. Leaf
    Component <|.. Composite
    Composite o-- Component
    note for Leaf "execute(): Do some work."
    note for Composite "execute(): Send all work to the child components."
```

Roles:

1. **Component** is an interface. It describes the operations that simple elements and complicated elements of the tree have in common.
2. **Leaf** is a basic element of the tree. It has no child elements.
   - Usually, the leaf components do most of the real work. They have no other object to send the work to.
3. **Container** has child elements. Another name for it is *composite*. Its children are leaves or other containers.
   - The concrete classes of its children are unknown to a container. It uses all child elements only through the component interface.
   - When a container gets a request, it sends the work to its child elements. It processes their intermediate results and gives the final result to the client.
4. **Client** uses all elements through the component interface. Thus the client works with simple elements and complicated elements of the tree in the same way.

## Sketch

```text
interface FileSystemNode
    method sizeInBytes(): integer

class File implements FileSystemNode
    field bytes: integer
    method sizeInBytes(): integer
        return bytes

class Folder implements FileSystemNode
    field children: List<FileSystemNode>
    method add(node: FileSystemNode)
        children.append(node)
    method remove(node: FileSystemNode)
        children.delete(node)
    method sizeInBytes(): integer
        total = 4096   // The folder entry itself.
        for each child in children
            total = total + child.sizeInBytes()
        return total

// The client does not know which nodes are folders.
root = new Folder()
docs = new Folder()
docs.add(new File(1200))
docs.add(new File(800))
root.add(docs)
root.add(new File(50))
print(root.sizeInBytes())
```

## Use it when

- You must implement an object structure that is like a tree.
  - The pattern gives two basic element types with a common interface: simple leaves and complicated containers.
  - A container can contain leaves and other containers. Thus you can construct a nested, recursive object structure like a tree.
- You want the client code to use simple elements and complicated elements in the same way.
  - All elements of the pattern have a common interface. Through this interface, the client does not need the concrete class of each object.

## How to implement

1. Make sure that you can show the core model of your application as a tree structure.
   - Try to divide the model into simple elements and containers.
   - Containers must be able to contain simple elements and also other containers.
2. Declare the component interface. Give it the methods that are applicable to simple components and to complicated components.
3. Create a leaf class for the simple elements. A program can have more than one leaf class.
4. Create a container class for the complicated elements.
   - Give this class an array field that keeps references to the child elements.
   - The array must accept leaves and containers. Thus declare it with the component interface type.
   - When you implement the methods of the component interface, remember: a container must send most of the work to its child elements.
5. Last, define the methods in the container that add and remove child elements.
   - You can declare these operations in the component interface. This breaks the Interface Segregation Principle, because the methods are empty in the leaf class.
   - But then the client can use all elements in the same way, also when it builds the tree.

## Benefits

- Complicated tree structures are easier to work with. Polymorphism and recursion help you.
- Open/Closed Principle: you can add new element types to the application and not break the existing code that works with the object tree.

## Costs

- A common interface can be difficult for classes with very different functions.
- In some cases, you must make the component interface too general. Then it is more difficult to understand.

## Relations

- You can use [Builder](builder.md) to create complicated [Composite](composite.md) trees, because its construction steps can be recursive.
- [Chain of Responsibility](chain-of-responsibility.md) is frequently used together with [Composite](composite.md). Then a leaf component can get a request and send it through the chain of all its parent components, as far as the tree root.
- You can use [Iterators](iterator.md) to go through [Composite](composite.md) trees.
- You can use [Visitor](visitor.md) to do an operation on all of a [Composite](composite.md) tree.
- To use less RAM, you can implement shared leaf nodes of a [Composite](composite.md) tree as [Flyweights](flyweight.md).
- [Composite](composite.md) and [Decorator](decorator.md) have similar structure diagrams. Both use recursive composition to arrange a number of objects with no fixed limit.
  - A [Decorator](decorator.md) is like a [Composite](composite.md) with only one child component.
  - Another important difference: [Decorator](decorator.md) adds responsibilities to the wrapped object. [Composite](composite.md) only adds together the results of its children.
  - The two patterns can also work together. You can use [Decorator](decorator.md) to extend the behavior of one object in a [Composite](composite.md) tree.
- Designs that use [Composite](composite.md) and [Decorator](decorator.md) very much can frequently get an advantage from [Prototype](prototype.md). It clones complicated structures, so you do not construct them again.
