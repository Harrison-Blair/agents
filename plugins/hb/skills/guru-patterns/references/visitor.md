# Visitor

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/visitor>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Behavioral

## Intent

Keep algorithms separate from the objects that they operate on.

## Problem

An application has a large structure of objects. Each node type is a class, and each node is an object. You must add a new operation.

The simple approach adds the operation as a method to each node class. Recursion then calls the method on each node. Because of polymorphism, the calling code does not depend on the concrete node classes. But this approach has problems:

- The node classes are already in production. A change to all of them can break the full application if a defect gets through.
- The main task of the node classes is different. The new operation does not belong in them.
- Later, more requests are probable. Each request needs more changes to these fragile classes.

## Solution

Put the new behavior into a separate class, the **visitor**. Do not put it into the existing classes. The object that had to do the behavior goes to a method of the visitor as an argument. Thus the method can use all necessary data of the object.

- The implementation of the behavior is probably a little different for each element class. Thus the visitor can have a set of methods, one for each element class. Each method takes an argument of a different type.
- These methods have different signatures, so polymorphism cannot select the correct one. A caller must check the class of each object to select the method, which is very complicated.
- Method overloading does not help, even in languages that support it. The exact class of each object is unknown in advance. Thus the compiler selects the method for the base class.

The pattern solves this problem with a technique named [Double Dispatch](https://refactoring.guru/design-patterns/visitor-double-dispatch). It runs the correct method on an object with no complicated conditionals.

- The client does not select the method. Each element gets the visitor and selects the method itself, because the element knows its own class.
- Each element "accepts" a visitor and calls the applicable visiting method of that visitor.
- This needs a small change to the element classes. But after that change, you can add more behaviors and not change them again.
- With one interface for all visitors, all elements work with each visitor that you add. To add a behavior for the elements, implement a new visitor class.

## Structure

```mermaid
classDiagram
    class Visitor {
        <<interface>>
        +visit(e: ElementA)
        +visit(e: ElementB)
    }
    class ConcreteVisitors {
        +visit(e: ElementA)
        +visit(e: ElementB)
    }
    class Element {
        <<interface>>
        +accept(v: Visitor)
    }
    class ConcreteElementA {
        +featureA()
        +accept(v: Visitor)
    }
    class ConcreteElementB {
        +featureB()
        +accept(v: Visitor)
    }
    class Client
    Visitor <|.. ConcreteVisitors
    Element <|.. ConcreteElementA
    Element <|.. ConcreteElementB
    Element ..> Visitor
    Visitor ..> ConcreteElementA
    Visitor ..> ConcreteElementB
    Client ..> ConcreteVisitors
    Client ..> Element
    note for ConcreteVisitors "visit(e: ElementB):\n// Visitor methods know the\n// concrete type of the\n// element it works with.\ne.featureB()"
    note for ConcreteElementB "accept(v):\nv.visit(this)"
    note for Client "element.accept(new ConcreteVisitor())"
```

Roles:

1. **Visitor** declares a set of visiting methods. Their arguments are the concrete elements of an object structure. In a language with overloading, these methods can have the same name. But their parameter types must be different.
2. **Concrete Visitors** each implement some versions of one behavior. Each version suits a different concrete element class.
3. **Element** declares a method that "accepts" visitors. Its one parameter has the type of the visitor interface.
4. **Concrete Elements** must implement the accept method. This method sends the call to the visitor method for the class of the current element.
   - A base element class can implement this method. But all subclasses must still override it and call the applicable method of the visitor.
5. **Client** is usually a collection or a different complex object, for example a [Composite](composite.md) tree. Usually clients do not know all the concrete element classes. They use the objects of the collection through an abstract interface.

## Sketch

```text
interface FileVisitor
    method visitDocument(d: Document)
    method visitFolder(f: Folder)

interface Node
    method accept(v: FileVisitor)

class Document implements Node
    field bytes
    method accept(v: FileVisitor)
        v.visitDocument(this)

class Folder implements Node
    field children: list of Node
    method accept(v: FileVisitor)
        v.visitFolder(this)

class SizeCounter implements FileVisitor
    field total = 0
    method visitDocument(d)
        total = total + d.bytes
    method visitFolder(f)
        for each child in f.children
            child.accept(this)

// Client
counter = new SizeCounter()
rootFolder.accept(counter)
print(counter.total)
```

## Use it when

- An operation must run on each element of a complex structure of objects, such as a tree.
  - A visitor implements one variant of the operation for each target class. Thus one operation works on a set of objects of different classes.
- You want to remove helper behaviors from the business logic.
  - Put each secondary behavior into a visitor class. Then the main classes of your application can focus on their main tasks.
- A behavior is applicable only to some classes of a hierarchy, but not to the other classes.
  - Move this behavior into a separate visitor class. Implement only the visiting methods for the applicable classes. Leave the other methods empty.

## How to implement

1. Declare the visitor interface. Add one visiting method for each concrete element class in the program.
2. Declare the element interface. For an existing element hierarchy, give its base class an abstract accept method. Its argument is a visitor object.
3. Implement the accept methods in all concrete element classes. Each one only calls the visiting method for its own element class.
4. The element classes use visitors only through the visitor interface. But visitors must know all concrete element classes. These classes are the parameter types of the visiting methods.
5. Each behavior that the element hierarchy cannot contain gets its own concrete visitor class. Implement all its visiting methods.
   - The visitor possibly needs private members of an element. Then you can make these members public, which breaks the encapsulation of the element. Or, if your language supports nested classes, put the visitor class inside the element class.
6. The client creates visitor objects and gives them to the elements through the accept methods.

## Benefits

- Open/Closed Principle: you can add a behavior for objects of different classes and not change these classes.
- Single Responsibility Principle: many versions of one behavior can be in one class.
- A visitor object can collect useful data while it works with different objects. This can help when the visitor goes through a complex structure, such as a tree, and works on each object in it.

## Costs

- Each time you add a class to the element hierarchy or remove one, you must update all visitors.
- Visitors possibly cannot use the private members of the elements that they work with.

## Relations

- [Visitor](visitor.md) is like a more powerful [Command](command.md). Its objects can do operations on objects of different classes.
- You can use [Visitor](visitor.md) to do an operation on a full [Composite](composite.md) tree.
- With [Iterator](iterator.md), [Visitor](visitor.md) can go through a complex data structure and do an operation on its elements, even if the elements have different classes.
